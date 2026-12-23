import base64
import binascii
import http.client
import json
import os
import re
import subprocess
from datetime import datetime
from pathlib import Path
from threading import Lock

from flask import Blueprint, Response, jsonify, request
from werkzeug.exceptions import HTTPException

local_tools = Blueprint("local_tools", __name__)
ROOT = Path(__file__).resolve().parent
WRITER = ROOT / "tools" / "export_problem_hwpx.py"
HWPX_LIMIT = 70 * 1024 * 1024
PNG_LIMIT = 10 * 1024 * 1024
ARCHIVE_LIMIT = ((PNG_LIMIT + 2) // 3) * 4 + 4096
MONITOR_LIMIT = 64 * 1024
hwpx_lock = Lock()
archive_lock = Lock()


def local_origin():
    port = request.environ.get("SERVER_PORT", "")
    host = f"127.0.0.1:{port}"
    if (
        port.isdecimal()
        and request.scheme == "http"
        and request.host == host
        and request.remote_addr in ("127.0.0.1", "::ffff:127.0.0.1")
    ):
        return f"http://{host}"
    return None


def response(status, data=b"", content_type=None):
    return Response(data, status=status, content_type=content_type,
                    headers={"Cache-Control": "no-store"})


@local_tools.route("/api/problem-hwpx", methods=["HEAD", "POST"], provide_automatic_options=False)
def problem_hwpx():
    origin = local_origin()
    sender = request.headers.get("Origin")
    if not origin or (sender != origin and (sender is not None or request.method == "POST")):
        return response(403)
    python = os.getenv("LEAN_HWPX_PYTHON")
    if not python:
        return response(503)
    if request.method == "HEAD":
        try:
            subprocess.run([python, "-B", str(WRITER), "--help"], timeout=5,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        except (OSError, subprocess.SubprocessError):
            return response(503)
        result = response(204)
        result.headers["X-Lean-Hwpx"] = "1"
        return result
    if request.content_type != "image/png":
        return response(415)
    length = request.content_length or 0
    if not 0 < length <= HWPX_LIMIT:
        return response(413)
    if not hwpx_lock.acquire(blocking=False):
        return response(429)
    try:
        request.max_content_length = HWPX_LIMIT
        png = request.get_data()
        if len(png) != length:
            return response(400)
        output = subprocess.run(
            [python, "-B", str(WRITER)], input=png, timeout=20,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True,
        ).stdout
        if len(output) > HWPX_LIMIT + 1024 * 1024:
            return response(422)
        result = response(200, output, "application/hwp+zip")
        result.headers["Content-Disposition"] = 'attachment; filename="problem.hwpx"'
        return result
    except HTTPException as error:
        return response(error.code)
    except (OSError, subprocess.SubprocessError):
        return response(422)
    finally:
        hwpx_lock.release()


def valid_folder(value, limit):
    return (
        isinstance(value, str) and bool(value) and value.strip() == value
        and len(value.encode("utf-16-le", errors="surrogatepass")) // 2 <= limit
        and len(value.encode("utf-8", errors="surrogatepass")) <= 255
        and not re.search(r'[<>:"/\\|?*\x00-\x1f\ud800-\udfff]|[.]$', value)
        and not re.match(r"(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)",
                         value, re.IGNORECASE)
    )


def archive_png(value):
    prefix = "data:image/png;base64,"
    if not isinstance(value, str) or not value.startswith(prefix):
        return None, 400
    encoded = value[len(prefix):]
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        return None, 400
    if len(data) > PNG_LIMIT:
        return None, 413
    if (
        len(data) < 57 or base64.b64encode(data).decode("ascii") != encoded
        or data[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        or not int.from_bytes(data[16:20], "big") or not int.from_bytes(data[20:24], "big")
    ):
        return None, 400
    offset = 8
    has_data = False
    while offset + 12 <= len(data):
        size = int.from_bytes(data[offset:offset + 4], "big")
        kind = data[offset + 4:offset + 8]
        offset += size + 12
        if kind == b"IDAT" and size:
            has_data = True
        if kind == b"IEND" and not size and has_data and offset == len(data):
            return data, 200
    return None, 400


def save_archive(payload):
    if not isinstance(payload, dict):
        return 400
    owner, image_id = payload.get("owner"), payload.get("id")
    uuid = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
    if not all(isinstance(item, str) and re.fullmatch(uuid, item, re.IGNORECASE)
               for item in (owner, image_id)):
        return 400
    subject, topic = payload.get("subject"), payload.get("topic")
    if not valid_folder(subject, 60) or not valid_folder(topic, 100):
        return 400
    data, status = archive_png(payload.get("png"))
    if data is None:
        return status

    directory = ROOT
    with archive_lock:
        for part in ("images", subject, topic):
            directory = directory / part
            try:
                directory.mkdir()
            except FileExistsError:
                pass
            if (
                not directory.is_dir() or directory.is_symlink()
                or directory.is_junction() or directory.resolve() != directory
            ):
                return 403
        path = directory / f"{owner.lower()}_{image_id.lower()}.png"
        try:
            handle = path.open("xb")
        except FileExistsError:
            stat = path.lstat()
            if path.is_symlink() or not path.is_file() or stat.st_nlink != 1:
                return 403
            return 200 if stat.st_size == len(data) and path.read_bytes() == data else 409
        try:
            with handle:
                handle.write(data)
        except OSError:
            path.unlink(missing_ok=True)
            raise
    return 200


@local_tools.post("/__lean/archive-image", provide_automatic_options=False)
def archive_image():
    origin = local_origin()
    if not origin or request.headers.get("Origin") != origin:
        status = 403
    elif not re.fullmatch(r"application/json(?:\s*;\s*charset=utf-8)?",
                          request.content_type or "", re.IGNORECASE):
        status = 415
    else:
        request.max_content_length = ARCHIVE_LIMIT
        try:
            status = save_archive(request.get_json())
        except HTTPException as error:
            status = error.code
        except OSError:
            status = 500
    result = jsonify(saved=status == 200)
    result.status_code = status
    result.headers["Cache-Control"] = "no-store"
    return result


ROLES = ("maker", "veo", "pi")
STATES = ("running", "waiting", "idle", "completed", "interrupted", "unknown")
STAGES = ("Room turn", "Queued room turn", "Room turn settled", "Room turn cancelled")


def monitor_time(value):
    if isinstance(value, str) and re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z", value
    ):
        try:
            datetime.fromisoformat(value)
        except ValueError:
            return None
        return value
    return None


def monitor_projection(status):
    if not isinstance(status, dict) or status.get("connected") is not True:
        return {"connected": False}
    observed_at = monitor_time(status.get("observedAt"))
    if not observed_at or not all(isinstance(status.get(key), list) for key in ("agents", "jobs", "events")):
        raise ValueError("Invalid monitor status")

    agents = []
    for row in status["agents"]:
        if isinstance(row, dict) and row.get("id") in ROLES:
            state, stage = row.get("state"), row.get("stage")
            agents.append({"id": row["id"], "state": state if state in STATES else "unknown",
                           "task": None, "stage": stage if stage in STAGES else None,
                           "observedAt": monitor_time(row.get("observedAt"))})
            if len(agents) == 3:
                break
    jobs = []
    for row in status["jobs"]:
        if isinstance(row, dict) and (row.get("id"), row.get("owner"), row.get("state")) == (
            "maker-room-delegation", "maker", "running"
        ):
            stage = row.get("stage")
            jobs.append({"id": row["id"], "owner": "maker", "state": "running",
                         "task": "Background delegation",
                         "stage": stage if isinstance(stage, str) and re.fullmatch(
                             r"1 live worker|(?:[2-9]|[1-9][0-9]{1,3}|10000) live workers", stage
                         ) else None, "observedAt": monitor_time(row.get("observedAt"))})
            break
    events = []
    for row in status["events"]:
        if not isinstance(row, dict):
            continue
        event_id, source, target = row.get("id"), row.get("from"), row.get("to")
        at = monitor_time(row.get("at"))
        if (at and source in ROLES and target in ROLES and source != target
                and isinstance(event_id, str) and re.fullmatch(r"[a-f0-9]{32}", event_id)):
            events.append({"id": event_id, "from": source, "to": target, "at": at,
                           "label": "Room assignment"})
    return {"connected": True, "observedAt": observed_at,
            "agents": agents, "jobs": jobs, "events": events[-100:]}


def read_monitor():
    connection = http.client.HTTPConnection("127.0.0.1", 8765, timeout=3.5)
    try:
        connection.request("GET", "/api/state")
        monitor = connection.getresponse()
        if not 200 <= monitor.status < 300 or not monitor.getheader("Content-Type", "").startswith("application/json"):
            raise ValueError("Monitor unavailable")
        data = monitor.read(MONITOR_LIMIT + 1)
        if len(data) > MONITOR_LIMIT:
            raise ValueError("Monitor response too large")
        return monitor_projection(json.loads(data))
    finally:
        connection.close()


@local_tools.get("/__lean_dashboard/state", provide_automatic_options=False)
def dashboard_state():
    origin = local_origin()
    if (
        not origin or request.headers.get("Origin") not in (None, origin)
        or request.headers.get("Sec-Fetch-Site") not in (None, "same-origin")
        or not request.referrer or not request.referrer.startswith(f"{origin}/")
    ):
        result = response(403)
    elif request.query_string:
        result = response(404)
    elif request.method != "GET":
        result = response(405)
        result.headers["Allow"] = "GET"
    else:
        try:
            result = response(200, json.dumps(read_monitor()), "application/json")
        except (OSError, ValueError, http.client.HTTPException):
            result = response(503)
    result.headers.update({
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
    })
    return result

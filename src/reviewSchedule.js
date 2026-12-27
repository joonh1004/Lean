const day = 86_400_000;
const daysByStreak = [1, 1, 3, 7, 14];

// Attempts are ordered newest first, including manual reviews from the library.
export function reviewSchedule(createdAt, logs) {
  if (!logs.length) {
    return { due: Date.parse(createdAt), streak: 0, mastered: false };
  }

  const lastFailure = logs.findIndex((attempt) => !attempt.correct);
  const streak = lastFailure === -1 ? logs.length : lastFailure;
  const mastered = streak >= daysByStreak.length;
  const due = mastered
    ? Infinity
    : Date.parse(logs[0].created_at) + daysByStreak[streak] * day;
  return { due, streak, mastered };
}

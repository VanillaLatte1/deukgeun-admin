export function defaultMemberStart(period: { startsAt: string; endsAt: string }, today: string) {
  return today >= period.startsAt && today <= period.endsAt ? today : period.startsAt;
}

// Ignore React's action metadata and the identity assigned after the first save.
export function memberFormSnapshot(form: FormData, override?: { name: string; value: string }) {
  const values = new Map<string, string>();
  for (const [name, value] of form.entries()) {
    if (!name.startsWith("$ACTION_") && name !== "participation_id") values.set(name, String(value));
  }
  if (override) values.set(override.name, override.value);
  return JSON.stringify([...values].sort(([a], [b]) => a.localeCompare(b)));
}

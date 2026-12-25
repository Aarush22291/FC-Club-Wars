import type { AttendanceTeam } from "@/contracts/models";

export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[\s]*[=+\-@\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function attendanceCsv(teams: AttendanceTeam[]): string {
  const header = ["Day", "Club", "Member ID", "Member name", "Status"]
    .map(csvCell)
    .join(",");
  const rows = teams.flatMap((team) =>
    team.members.map((member) =>
      [team.day, team.teamName, member.id, member.name, member.status]
        .map(csvCell)
        .join(","),
    ),
  );
  return [header, ...rows].join("\r\n") + "\r\n";
}

export function attendanceCsvStream(
  teams: AttendanceTeam[],
): ReadableStream<Uint8Array> {
  function* lines() {
    yield (
      ["Day", "Club", "Member ID", "Member name", "Status"]
        .map(csvCell)
        .join(",") + "\r\n"
    );
    for (const team of teams)
      for (const member of team.members) {
        yield (
          [team.day, team.teamName, member.id, member.name, member.status]
            .map(csvCell)
            .join(",") + "\r\n"
        );
      }
  }
  const iterator = lines();
  const encoder = new TextEncoder();
  return new ReadableStream({
    pull(controller) {
      const next = iterator.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    cancel() {
      iterator.return?.();
    },
  });
}

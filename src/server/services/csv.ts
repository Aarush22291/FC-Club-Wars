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

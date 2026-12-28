// A variable member on both days occupies one team slot.
export const FIXED_MEMBERS = 4;
export const VARIABLE_LIMIT = 4;
export const TEAM_LIMIT = FIXED_MEMBERS + VARIABLE_LIMIT;

export function variableIds(rosters: { variable: { id: string }[] }[]) {
  return new Set(
    rosters.flatMap(({ variable }) => variable.map(({ id }) => id)),
  );
}

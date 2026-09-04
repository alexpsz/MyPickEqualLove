import type { Song } from "../schema/music";

export type OshimenRelation = "participation" | "solo" | "unit" | "center";
export function oshimenRelations(
  song: Song,
  memberId: string,
): OshimenRelation[] {
  if (!memberId) return [];
  const relations: OshimenRelation[] = [];
  if (song.memberIds?.includes(memberId)) {
    relations.push("participation");
    if (song.trackType === "solo" && song.memberIds.length === 1)
      relations.push("solo");
    if (song.trackType === "unit") relations.push("unit");
  }
  if (song.centerMemberIds?.includes(memberId)) relations.push("center");
  return relations;
}

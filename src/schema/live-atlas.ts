export interface LiveAtlasOffer {
  readonly sourceRevision: string;
  readonly groupId: string;
  readonly eventId: string;
  readonly performances: readonly {
    readonly id: string;
    readonly localId: string;
    readonly label: string;
    readonly songIds: readonly string[];
  }[];
}

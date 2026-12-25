/** Something that the person who asked can understand and change. Everything else is a 500. */
export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

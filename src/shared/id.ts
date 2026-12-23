/** Random identifier. Works without a secure context, unlike crypto.randomUUID. */
export const newId = (): string =>
    [...crypto.getRandomValues(new Uint8Array(16))]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

/** AES-GCM sealing for every stored record. The key cannot be exported by scripts. */
export interface SealedBox {
    iv: Uint8Array<ArrayBuffer>;
    data: ArrayBuffer;
}

export const createKey = (): Promise<CryptoKey> =>
    crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

/** `context` binds a box to its store and record, so boxes cannot be swapped around. */
export const seal = async (key: CryptoKey, context: string, value: unknown): Promise<SealedBox> => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) },
        key,
        new TextEncoder().encode(JSON.stringify(value))
    );
    return { iv, data };
};

export const open = async <T>(key: CryptoKey, context: string, box: SealedBox): Promise<T> => {
    const plain = await crypto.subtle.decrypt(
        {
            name: 'AES-GCM',
            iv: new Uint8Array(box.iv),
            additionalData: new TextEncoder().encode(context),
        },
        key,
        box.data
    );
    return JSON.parse(new TextDecoder().decode(plain)) as T;
};

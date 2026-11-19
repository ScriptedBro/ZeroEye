declare module "snarkjs" {
  export interface Groth16ProofObject {
    pi_a: string[];
    pi_b: string[][];
    pi_c: string[];
    protocol: string;
    curve: string;
  }

  export const groth16: {
    fullProve(
      input: Record<string, string | number | bigint | string[]>,
      wasmFile: string | Uint8Array,
      zkeyFileName: string | Uint8Array
    ): Promise<{
      proof: Groth16ProofObject;
      publicSignals: string[];
    }>;
    verify(
      vkVerifier: Record<string, unknown>,
      publicSignals: string[],
      proof: Groth16ProofObject
    ): Promise<boolean>;
  };
}

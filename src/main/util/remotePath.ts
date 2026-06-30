import { posix } from "node:path";

/** Manipulação de caminhos remotos (SFTP é sempre POSIX, independente do SO local). */
export const remotePath = {
  join: (base: string, ...parts: string[]): string =>
    posix.normalize(posix.join(base, ...parts)),
  up: (p: string): string => posix.dirname(p),
  base: (p: string): string => posix.basename(p),
};

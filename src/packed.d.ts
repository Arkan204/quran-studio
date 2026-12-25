/** A large file that is in the finished site as a zip, see `packed` in vite.config.ts. */
declare module '*?packed' {
  const file: {
    url: string;
    /** The byte of the zip where the packed file begins, and how many bytes it has. */
    start: number;
    size: number;
    /** Bytes of the file itself. */
    full: number;
  };
  export default file;
}

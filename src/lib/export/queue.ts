/** Does its jobs one after the other. */
export class Queue {
  /** Settles when every job so far is done. Rejects when one failed; the jobs behind it are not done then. */
  done: Promise<void> = Promise.resolve();

  add(job: () => Promise<void>): void {
    this.done = this.done.then(job);
    this.done.catch(() => {}); // not lost, only not reported twice: whoever waits for `done` gets the error
  }
}

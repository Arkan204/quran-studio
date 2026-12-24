/** A key that is held down too long presses a button once. The next press would already be for something else. */
export function held(event: KeyboardEvent): void {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}

/** Has a key pressed the button, and not a mouse or a finger? */
export const byKey = ({ detail }: MouseEvent): boolean => detail === 0;

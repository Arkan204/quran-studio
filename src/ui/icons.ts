import arrow from 'lucide-static/icons/arrow-left.svg?raw';
import back from 'lucide-static/icons/arrow-right.svg?raw';
import captions from 'lucide-static/icons/captions.svg?raw';
import check from 'lucide-static/icons/check.svg?raw';
import chevron from 'lucide-static/icons/chevron-down.svg?raw';
import copy from 'lucide-static/icons/copy.svg?raw';
import down from 'lucide-static/icons/arrow-down.svg?raw';
import download from 'lucide-static/icons/download.svg?raw';
import eye from 'lucide-static/icons/eye.svg?raw';
import film from 'lucide-static/icons/clapperboard.svg?raw';
import hand from 'lucide-static/icons/pointer.svg?raw';
import image from 'lucide-static/icons/image-plus.svg?raw';
import keyboard from 'lucide-static/icons/keyboard.svg?raw';
import languages from 'lucide-static/icons/languages.svg?raw';
import larger from 'lucide-static/icons/a-arrow-up.svg?raw';
import left from 'lucide-static/icons/arrow-left.svg?raw';
import lock from 'lucide-static/icons/lock.svg?raw';
import maximize from 'lucide-static/icons/maximize.svg?raw';
import merge from 'lucide-static/icons/merge.svg?raw';
import mic from 'lucide-static/icons/mic.svg?raw';
import minus from 'lucide-static/icons/minus.svg?raw';
import move from 'lucide-static/icons/move.svg?raw';
import music from 'lucide-static/icons/file-music.svg?raw';
import palette from 'lucide-static/icons/palette.svg?raw';
import pause from 'lucide-static/icons/pause.svg?raw';
import play from 'lucide-static/icons/play.svg?raw';
import plus from 'lucide-static/icons/plus.svg?raw';
import redo from 'lucide-static/icons/undo-2.svg?raw';
import repeat from 'lucide-static/icons/repeat.svg?raw';
import reset from 'lucide-static/icons/rotate-ccw.svg?raw';
import right from 'lucide-static/icons/arrow-right.svg?raw';
import scissors from 'lucide-static/icons/scissors.svg?raw';
import search from 'lucide-static/icons/search.svg?raw';
import share from 'lucide-static/icons/share-2.svg?raw';
import skipBack from 'lucide-static/icons/skip-back.svg?raw';
import skipForward from 'lucide-static/icons/skip-forward.svg?raw';
import smaller from 'lucide-static/icons/a-arrow-down.svg?raw';
import trash from 'lucide-static/icons/trash-2.svg?raw';
import undo from 'lucide-static/icons/redo-2.svg?raw';
import up from 'lucide-static/icons/arrow-up.svg?raw';
import voice from 'lucide-static/icons/mic-vocal.svg?raw';
import volume from 'lucide-static/icons/volume-2.svg?raw';
import warning from 'lucide-static/icons/triangle-alert.svg?raw';
import x from 'lucide-static/icons/x.svg?raw';
import zoomIn from 'lucide-static/icons/zoom-in.svg?raw';
import zoomOut from 'lucide-static/icons/zoom-out.svg?raw';

const files = {
  arrow, back, captions, check, chevron, copy, down, download, eye, film, hand, image, keyboard, languages, larger, left, lock, maximize, merge, mic, minus, move, music, palette,
  pause, play, plus, redo, repeat, reset, right, scissors, search, share, skipBack, skipForward, smaller, trash, undo, up, voice, volume, warning, x, zoomIn, zoomOut
};

export type IconName = keyof typeof files;

/** Only the shapes inside each Lucide file; the size and the stroke belong to Icon.svelte. */
export const shapes = Object.fromEntries(
  Object.entries(files).map(([name, svg]) => [name, svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'))])
) as Record<IconName, string>;

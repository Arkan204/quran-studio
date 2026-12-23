import { ADTS, FLAC, MATROSKA, MP3, MP4, OGG, QTFF, WAVE, WEBM, type InputFormat } from 'mediabunny';

/**
 * The files that the studio opens. ALL_FORMATS would also read playlists and MPEG-TS. The studio offers neither of them, and some
 * damaged MPEG-TS files make the page stand still for ever.
 */
export const FORMATS: InputFormat[] = [MP4, QTFF, MATROSKA, WEBM, WAVE, OGG, FLAC, MP3, ADTS];

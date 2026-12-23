import { join } from 'path';

/** Browser state of the logged-in mock user, written by login.setup.ts. */
export const AUTH_FILE = join(__dirname, '..', '.auth', 'mock-user.json');

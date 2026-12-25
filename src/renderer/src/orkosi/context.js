/**
 * context.js — what every screen of Orkosi in the app can ask for: who is signed in, the workspace acted for, the
 * product in front, and how to go to another page or say something.
 */
import { createContext, useContext } from 'react';

/**
 * @typedef {{
 *   me: any,                       // GET /api/auth/me: the person, their workspaces (`companies`) and permissions
 *   role: string|null,             // their role in the workspace acted for: owner, admin, member, viewer
 *   origin: string,                // the address of the stage (pictures with a relative address are read from it)
 *   products: any[],               // GET /api/products
 *   product: any|null,             // the product in front (id, slug, name …), or null when there is none
 *   setProduct: (slug: string) => void,
 *   reloadProducts: () => Promise<void>,
 *   reloadMe: () => Promise<void>,
 *   go: (pageId: string, params?: Record<string, any>) => void,
 *   params: Record<string, any>,   // what the page was opened with (`go('tasks', { task: 12 })`)
 *   toast: (words: string, kind?: 'error'|'ok') => void,
 *   buildHere: (taskId: number) => void,  // "Build this task on this computer"
 *   wall?: (err: any) => boolean,         // a refusal at a limit of the plan opens the wall (Wall.jsx); true when it did
 *   openWall?: (limit: any) => boolean,   // the wall of a limit the limits answer says is reached
 * }} Orkosi
 */
export const OrkosiContext = createContext(/** @type {Orkosi|null} */ (null));

/** @returns {Orkosi} */
export function useOrkosi() {
  const value = useContext(OrkosiContext);
  if (!value) throw new Error('A screen of Orkosi is drawn outside the app.');
  return value;
}

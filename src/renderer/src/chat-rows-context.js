/**
 * chat-rows-context.js — what the chat around the rows of a conversation wants of them: the steps the find bar
 * needs open, the notice that confirms a copy, and how a file named in the conversation is opened in the app.
 * (Its own file, so the rows and the Markdown of a message can both read it without reading each other.)
 */
import { createContext } from 'react';

/**
 * @type {import('react').Context<{ open: Set<string>, toast: ((words: string, tone?: string) => void)|null,
 *   openFile: ((path: string) => void)|null, dir?: string|null }>}
 *   `dir`: the folder of the conversation, so a file's place is said from it rather than from the root of the disk
 */
export const ChatRowsContext = createContext({ open: new Set(), toast: null, openFile: null, dir: null });

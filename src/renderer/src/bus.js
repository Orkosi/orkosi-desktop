/**
 * bus.js — one part of the interface asking another for something, without either holding the other: "show this
 * page of Orkosi", "build this task on this computer".
 */
const bus = new EventTarget();

const tell = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
const hear = (name, listener) => {
  const wrapped = (event) => listener(event.detail);
  bus.addEventListener(name, wrapped);
  return () => bus.removeEventListener(name, wrapped);
};

/** Shows a page of Orkosi by its id in the bar (`tasks`, `plan`, `settings:profile`), with what it is opened on. */
export const showPage = (page, params = {}) => tell('page', { page, params });
export const onShowPage = (listener) => hear('page', listener);

/** Builds a task on this computer: the Build place takes it into a folder and starts the coding tool. */
export const buildTaskHere = (taskId) => tell('build-task', { taskId: Number(taskId) });
export const onBuildTaskHere = (listener) => hear('build-task', listener);

/** Starts a chat with the coding tool in a folder of this computer: the "New chat" of the left bar, from a screen. */
export const startChat = () => tell('new-chat', {});
export const onStartChat = (listener) => hear('new-chat', listener);

/** A standalone local draft. The text is never persisted as a hosted product or sent to a tool here. */
export const openLocalIdea = (folder, words) => tell('local-idea', { folder, words });
export const onLocalIdea = (listener) => hear('local-idea', listener);

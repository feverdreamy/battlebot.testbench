// The address of a thread. Threads are files of their own and lie in public/js/ under the name they have in client/ (PAGES in tools/build.js).
// The bundle that asks lies somewhere else for every page: /js/lab.js, /js/fun/lab.js, and the page itself comes in pieces, /js/page/part-….js.
// So the folder /js/ counts and not the place of the piece. Without a bundle (in Node) it is the file in client/.
export const threadAt = (file, from = import.meta.url) => new URL(file, from.replace(/\/js\/.*$/, '/js/'));

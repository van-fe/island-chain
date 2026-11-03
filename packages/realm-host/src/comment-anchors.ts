/** Script and stylesheet placeholders retain their authored positions in an HTML Entry. */
export function collectCommentAnchors(root: HTMLElement): Map<string, Comment> {
  const anchors = new Map<string, Comment>();
  const walker = root.ownerDocument.createTreeWalker(root, 128);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    anchors.set((node as Comment).data, node as Comment);
  }
  return anchors;
}

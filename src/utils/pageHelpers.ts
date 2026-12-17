import { CanvasComment, CanvasPage, DesignProject } from '../types/design';

/**
 * Ensures a DesignProject always exposes a consistent CanvasPage[] array while keeping
 * top-level `headings / artboards / stickyNotes / shapes / strokes / comments` synchronized
 * with the active page (full backward compatibility with board.json & MCP server tools).
 */
export function getProjectPages(project: DesignProject): CanvasPage[] {
  if (project.pages && project.pages.length > 0) {
    const activeId = project.activePageId || project.pages[0].id;
    const hasActive = project.pages.some((p) => p.id === activeId);
    const resolvedActiveId = hasActive ? activeId : project.pages[0].id;
    return project.pages.map((pg) =>
      pg.id === resolvedActiveId
        ? {
            ...pg,
            headings: project.headings,
            artboards: project.artboards,
            stickyNotes: project.stickyNotes,
            shapes: project.shapes ?? pg.shapes ?? [],
            strokes: project.strokes ?? pg.strokes ?? [],
            comments: project.comments,
          }
        : {
            ...pg,
            shapes: pg.shapes || [],
            strokes: pg.strokes || [],
          },
    );
  }
  return [
    {
      id: project.activePageId || 'page-1',
      name: 'Page 1',
      headings: project.headings,
      artboards: project.artboards,
      stickyNotes: project.stickyNotes,
      shapes: project.shapes || [],
      strokes: project.strokes || [],
      comments: project.comments,
    },
  ];
}

/** The designated project cover can live on any page. Older canvases use their first visible board. */
export function projectThumbnail(project: DesignProject) {
  const pages = getProjectPages(project);
  for (const page of pages) {
    const chosen = page.artboards.find(board => board.id === page.thumbnailArtboardId && !board.hidden);
    if (chosen) return chosen;
  }
  return pages.flatMap(page => page.artboards).find(board => !board.hidden);
}

export function commentTarget(page: CanvasPage, c: CanvasComment) {
  if (c.artboardId) return page.artboards.find(board => board.id === c.artboardId);
  if (c.layerId) return page.stickyNotes.find(note => note.id === c.layerId) ??
    page.headings.find(heading => heading.id === c.layerId) ?? page.shapes?.find(shape => shape.id === c.layerId);
}

// Legacy pins have only absolute coordinates. Derive their offsets before the first
// move. Keep the last canvas position usable after a deletion or in an older client.
function anchorComments(page: CanvasPage) {
  if (!page.comments?.length) return page;
  const comments = page.comments.map(c => {
    const target = commentTarget(page, c);
    if (!target) return c;
    const offset = c.offset ?? {
      x: c.canvasX === undefined ? 0 : c.canvasX - target.x,
      y: c.canvasY === undefined ? 0 : c.canvasY - target.y,
    };
    const canvasX = target.x + offset.x, canvasY = target.y + offset.y;
    return c.offset && c.canvasX === canvasX && c.canvasY === canvasY ? c : { ...c, offset, canvasX, canvasY };
  });
  return comments.every((c, i) => c === page.comments[i]) ? page : { ...page, comments };
}

export function syncProjectPages(project: DesignProject): DesignProject {
  const pages = getProjectPages(project).map(anchorComments);
  const activePageId =
    project.activePageId && pages.some((p) => p.id === project.activePageId)
      ? project.activePageId
      : pages[0].id;
  const active = pages.find((p) => p.id === activePageId) || pages[0];
  return {
    ...project,
    pages,
    activePageId: active.id,
    headings: active.headings,
    artboards: active.artboards,
    stickyNotes: active.stickyNotes,
    shapes: active.shapes || [],
    strokes: active.strokes || [],
    comments: active.comments,
  };
}

export function switchProjectPage(project: DesignProject, targetPageId: string): DesignProject {
  const pages = getProjectPages(project);
  const target = pages.find((p) => p.id === targetPageId);
  if (!target) return project;
  return {
    ...project,
    pages,
    activePageId: target.id,
    headings: target.headings,
    artboards: target.artboards,
    stickyNotes: target.stickyNotes,
    shapes: target.shapes || [],
    strokes: target.strokes || [],
    comments: target.comments,
  };
}

export function addProjectPage(project: DesignProject): DesignProject {
  const pages = getProjectPages(project);
  const nextIndex = pages.length + 1;
  const newPage: CanvasPage = {
    id: `page-${Date.now()}`,
    name: `Page ${nextIndex}`,
    headings: [],
    artboards: [],
    stickyNotes: [],
    shapes: [],
    strokes: [],
    comments: [],
  };
  const nextPages = [...pages, newPage];
  return {
    ...project,
    pages: nextPages,
    activePageId: newPage.id,
    headings: newPage.headings,
    artboards: newPage.artboards,
    stickyNotes: newPage.stickyNotes,
    shapes: newPage.shapes || [],
    strokes: newPage.strokes || [],
    comments: newPage.comments,
  };
}

export function renameProjectPage(
  project: DesignProject,
  pageId: string,
  name: string,
): DesignProject {
  const pages = getProjectPages(project).map((p) => (p.id === pageId ? { ...p, name } : p));
  return { ...project, pages };
}

export function deleteProjectPage(project: DesignProject, pageId: string): DesignProject {
  const pages = getProjectPages(project);
  if (pages.length <= 1) return project;
  const remaining = pages.filter((p) => p.id !== pageId);
  const nextActive =
    project.activePageId === pageId
      ? remaining[0]
      : remaining.find((p) => p.id === project.activePageId) || remaining[0];
  return {
    ...project,
    pages: remaining,
    activePageId: nextActive.id,
    headings: nextActive.headings,
    artboards: nextActive.artboards,
    stickyNotes: nextActive.stickyNotes,
    shapes: nextActive.shapes || [],
    strokes: nextActive.strokes || [],
    comments: nextActive.comments,
  };
}

/** Generate a unique `.html` filename across all artboards on all pages of a project */
export function makeUniqueArtboardFileName(project: DesignProject, baseFileName: string): string {
  const pages = getProjectPages(project);
  const used = new Set<string>();
  for (const pg of pages) {
    for (const ab of pg.artboards) {
      used.add(ab.fileName.toLowerCase());
    }
  }
  const stem = baseFileName.replace(/\.html$/i, '').replace(/-copy(-\d+)?$/i, '');
  let idx = 1;
  while (true) {
    const candidate = idx === 1 ? `${stem}-copy.html` : `${stem}-copy-${idx}.html`;
    if (!used.has(candidate.toLowerCase())) return candidate;
    idx += 1;
  }
}

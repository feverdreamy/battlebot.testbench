// A program without the ``` fence that agents like to put around it. Written without patterns that crawl through long runs of spaces.
export const bare = (code) => { let c = String(code ?? '').trim(); if (c.startsWith('```')) c = c.slice(3).replace(/^(javascript|js)\b/, ''); if (c.endsWith('```')) c = c.slice(0, -3); return c.trim(); };

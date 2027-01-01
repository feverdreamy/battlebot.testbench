// What the server says an agent is doing between two changes, { tool, about } (server/does.js, "a, b" when it is about more than one
// thing), as the call that the bench can show with hands (stage/idle.js: CALLS). null: there is nothing to show for it, or hands show it
// already because it has changed the machine.
import { COMPONENTS } from '../../../core/catalog.js';
import { SECTIONS } from '../../../core/catalog/shop.js';

const known = (id) => Object.hasOwn(COMPONENTS, id);

const FROM = {
  catalogue(about) {
    if (!about) return { ids: [], name: 'parts' };
    if (known(about)) return { ids: [about], name: COMPONENTS[about].name, section: SECTIONS.find((s) => s.kinds.includes(COMPONENTS[about].kind))?.name };
    const section = SECTIONS.find((s) => s.id === about || s.name === about);
    return section ? { ids: [], name: section.name, section: section.say } : { ids: [], name: about, search: about, section: 'searched for' };
  },
  manual: (about) => ({ heading: about ?? undefined }),
  look: (about, view) => ({ ids: here(about, view) }),
  measure: (about, view) => ({ ids: here(about, view) }),
  design: (about, view) => ({ tool: 'preview', ids: here(about, view) }),
  notebook: (about) => ({ tool: 'note', text: about ?? undefined }),
  driver: (about) => ({ tool: 'driver', name: 'driver', text: about ? `the driver: ${about}` : 'how the driver fights' }),
  script: (about) => ({ tool: 'script', name: 'script', text: about ? `the program: ${about}` : 'the program of the driver' }),
};

// the parts of the machine that are meant, by their names
function here(about, view) {
  const names = (about ?? '').split(/,\s*|\s+to\s+/).map((one) => one.trim().split('.')[0]).filter(Boolean);
  return names.filter((id) => view.items.has(id) || view.loose.has(id));
}

export function callOf({ tool, about = null } = {}, view) {
  const call = Object.hasOwn(FROM, tool ?? '') ? FROM[tool](about, view) : null;
  return call && { tool, ...call };
}

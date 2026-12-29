// New T3 threads from Flow (docs/office-bridge.md "Start a thread from Flow"): what the bridge offers with the thread
// index, and carrying out a start action.
//
//   readStartOptions(db, models)   {projects: [{id, title, folder, model?}], models: [{id, label, provider}]}: T3's
//                                  projects, most recently used first. Folder names only, never paths, and nothing is
//                                  read from the project folders. model: what a thread there starts on when none is picked
//   flatModels(providers)          the enabled accounts' models (localProviders) as one list; readStartOptions offers at
//                                  most MODELS_MAX of them, the projects' own first
//   createStarter({DatabaseSync, path, models, run})   async (action, signal) -> {ok, message, data?: {threadId}}
import {basename} from 'node:path';

import {parseModel} from '../lib/office-model.mjs';
import {startThread} from './office-bridge-conductor.mjs';
import {parseJson, short} from './office-bridge-t3.mjs';

const threads = 'orchestration_v2_projection_threads';
const PROJECTS_MAX = 100, MODELS_MAX = 200, TEXT_MAX = 8000;

function rows(db, sql, ...args) {
  try { return db.prepare(sql).all(...args); }
  catch (error) { if (/no such (table|column)/.test(error.message)) return []; throw error; }
}
const idOf = selection => parseModel(`${selection?.instanceId ?? ''}:${selection?.model ?? ''}`)?.id;

export const flatModels = providers => (providers ?? []).flatMap(p => p.models.map(m => ({id: m.id, label: m.label, provider: p.label})));

export function readStartOptions(db, models = []) {
  const known = new Set(models.map(m => m.id));
  const usable = id => !!id && (!known.size || known.has(id));
  const last = new Map();
  let anywhere;
  // Newest first: when each project was last used, and the model its newest top-level thread runs on.
  for (const row of rows(db, `SELECT project_id, updated_at, payload_json FROM ${threads} WHERE deleted_at IS NULL ORDER BY updated_at DESC`)) {
    const payload = parseJson(row.payload_json);
    if (payload.lineage?.parentThreadId) continue;
    const seen = last.get(row.project_id) ?? {at: String(row.updated_at ?? '')}, model = idOf(payload.modelSelection);
    if (!seen.model && usable(model)) seen.model = model;
    if (!anywhere && usable(model)) anywhere = model;
    last.set(row.project_id, seen);
  }
  const projects = rows(db, 'SELECT * FROM projection_projects')
    .filter(p => typeof p.project_id === 'string' && p.project_id && !p.deleted_at && !p.archived_at && p.workspace_root)
    .map(p => {
      const folder = short(basename(String(p.workspace_root).replaceAll('\\', '/')), 80), chosen = idOf(parseJson(p.default_model_selection_json));
      // T3's command line needs a model when the project has no default: the one last used there, else anywhere.
      const model = usable(chosen) ? chosen : last.get(p.project_id)?.model ?? anywhere;
      return {id: p.project_id, title: short(p.title, 80) || folder, folder, ...(model ? {model} : {}), _at: last.get(p.project_id)?.at ?? ''};
    })
    .sort((a, b) => b._at.localeCompare(a._at) || a.title.localeCompare(b.title));
  const offered = projects.slice(0, PROJECTS_MAX).map(({_at, ...p}) => p);
  if (models.length <= MODELS_MAX) return {projects: offered, models};
  const own = new Set(offered.map(p => p.model));
  let room = MODELS_MAX - models.filter(m => own.has(m.id)).length;
  return {projects: offered, models: models.filter(m => own.has(m.id) || room-- > 0)};
}

// A thread's title, from the action or the message's first line. It is a command argument: a leading dash must not read
// as an option, and on Windows (where t3 is a .cmd run by cmd.exe) nothing in it may mean anything to the shell. A card's
// title can be someone else's words.
export function titleOf(action, platform = process.platform) {
  let title = short(action.title, 160) || short(action.text.split('\n').find(line => line.trim()), 80);
  if (platform === 'win32') title = title.replace(/["%!^&|<>()`]+/g, ' ').replace(/ +/g, ' ').replace(/[\\\s]+$/, '');
  return title.replace(/^[-\s]+/, '').trim() || 'New thread';
}

export function createStarter({DatabaseSync, path, models = () => [], run = startThread, platform = process.platform}) {
  const failure = message => ({ok: false, message});
  return async (action, signal) => {
    if (typeof action.text !== 'string' || !action.text.trim() || action.text.length > TEXT_MAX) return failure('The first message is empty or too long.');
    let project, root;
    try {
      const db = new DatabaseSync(path, {readOnly: true});
      try {
        db.exec('PRAGMA busy_timeout=500');
        project = readStartOptions(db, models()).projects.find(p => p.id === action.agentId);
        root = project && rows(db, 'SELECT workspace_root FROM projection_projects WHERE project_id=?', project.id)[0]?.workspace_root;
      } finally { db.close(); }
    } catch { return failure('Could not read T3 Code on this computer.'); }
    if (!root) return failure('That project is not in T3 Code any more.');
    // cmd.exe would read these in the folder's path as its own syntax.
    if (platform === 'win32' && /["%!^&|<>]/.test(root)) return failure('Windows cannot pass that project folder\'s name to T3 Code. Start this one in T3 Code.');
    const chosen = parseModel(action.model || project.model || '');
    if (action.model && (!chosen || (models().length && !models().some(m => m.id === chosen.id)))) return failure('That model is not enabled in T3 Code. Pick another one.');
    try {
      const made = await run({path, project: root, title: titleOf(action, platform), message: action.text, signal, ...(chosen ? {provider: chosen.instanceId, model: chosen.model} : {})});
      return {ok: true, message: `Started in ${project.title}.`, data: {threadId: made.threadId}};
    } catch {
      // The command's own errors can include local paths or sign-in output.
      return failure('T3 Code could not start it. Check that it is running and that this model works there.');
    }
  };
}

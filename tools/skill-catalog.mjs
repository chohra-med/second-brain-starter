#!/usr/bin/env node
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const OPTIONAL = new Map([
  ['design-check','design'], ['design-inspiration','design'], ['design-from-tokens','design'],
  ['reviewer-slides','presentation'], ['readme-generator','documentation'],
  ['factory','coordination'],
  ['view-usage','measurement'], ['token-usage','measurement'],
]);
const destination = /^\.(agents|claude)\/skills\/([a-z0-9][a-z0-9-]*)\/SKILL\.md$/;

export function catalog(manifest) {
  if (!Array.isArray(manifest?.entries)) throw new Error('Invalid template manifest');
  const skills = new Map();
  for (const entry of manifest.entries) {
    const match = destination.exec(entry?.destination || '');
    if (!match) continue;
    const [,client,id] = match;
    const record = skills.get(id) || {id,group:OPTIONAL.get(id)||'core',clients:{}};
    if (Object.hasOwn(record.clients,client)) throw new Error('Duplicate skill for client: '+id);
    record.clients[client] = entry.destination;
    skills.set(id,record);
  }
  return [...skills.values()].sort((a,b)=>a.id.localeCompare(b.id));
}


export function previewSkillProfile(manifest, client, {groups = [], required = []} = {}) {
  if (client !== 'agents' && client !== 'claude') throw new Error('Choose a supported client');
  const known = new Set(OPTIONAL.values());
  if (!Array.isArray(groups) || groups.some(group => !known.has(group))) throw new Error('Unknown optional group');
  if (!Array.isArray(required) || required.some(id => typeof id !== 'string')) throw new Error('Invalid required skill list');
  const all = catalog(manifest).filter(record => Object.hasOwn(record.clients, client));
  const missing = required.filter(id => !all.some(record => record.id === id));
  const selected = all.filter(record => record.group === 'core' || groups.includes(record.group) ||
    required.includes(record.id));
  return {client, selected, excluded: all.filter(record => !selected.includes(record)), missing,
    status: missing.length ? 'missing_required_skill' : 'preview_only'};
}


if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const input=process.argv[2] || fileURLToPath(new URL('../template-manifest.json',import.meta.url));
    const records=catalog(JSON.parse(readFileSync(input,'utf8')));
    process.stdout.write(JSON.stringify({profile:'preview',skills:records},null,2)+'\n');
  } catch (error) {
    process.stderr.write(error.message+'\n');
    process.exitCode=2;
  }
}


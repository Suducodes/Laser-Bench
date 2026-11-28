// Deterministic scenes for screenshots: ?demo=<name>.
import * as THREE from 'three';
import type { App } from './app';
import { derive } from './physics/laser';

export function runDemo(app: App, name: string) {
  const { stage, st } = app;
  stage.manual = true;
  const Ith = () => derive(st.dev, st.s.Ths, st.s.Rf).Ith;
  const at = (k: number) => st.set((s) => { s.I = Math.min(st.dev.Imax, k * Ith()); });
  switch (name) {
    case 'bench': app.setTab('char', false); at(1.6); stage.advance(1.5); break;
    case 'bench-off': app.setTab('char', false); at(0); stage.advance(1.5); break;
    case 'nolens': app.setTab('char', false); at(1.6); st.set((s) => { s.lensIn = false; }, 'ui'); stage.advance(2); break;
    case 'chip': app.setTab('char', false); at(1.6); app.setZoom('chip', false); stage.advance(2); break;
    case 'cavity-led': app.setTab('lasing', false); app.setZoom('cavity', false); at(0.7); stage.advance(8); break;
    case 'cavity': app.setTab('lasing', false); app.setZoom('cavity', false); at(1.8); stage.advance(10); break;
    case 'structure': app.setTab('structure', false); st.set((s) => { s.layer = 4; }, 'ui'); stage.advance(1); break;
    case 'open': app.setTab('char', false); at(1.6); st.set((s) => { s.explode = true; }, 'ui'); stage.jump({ pos: new THREE.Vector3(-2, 42, 62), target: new THREE.Vector3(-14, 9, 0) }); stage.advance(2.5); break;
    case 'explode': app.setTab('structure', false); st.set((s) => { s.explode = true; s.layer = 4; }, 'ui'); stage.advance(2); break;
    case 'homo': app.setTab('lasing', false); app.setZoom('cavity', false); st.setDevice('homo'); at(1.5); stage.advance(8); break;
    case 'switch': app.setTab('char', false); at(1.6); st.runTransient('on'); stage.advance(2.4); break;
    case 'hot': app.setTab('char', false); st.set((s) => { s.Ths = 273.15 + 60; s.I = 0.1; }); stage.advance(1); break;
    case 'ir': app.setTab('char', false); st.setDevice('ir1550'); at(1.8); stage.advance(1.5); break;
    default: stage.advance(1);
  }
  stage.advance(0.05);
  app.frozen = true; stage.manual = false; stage.wake(3);
  document.title += ' [ready]';
}

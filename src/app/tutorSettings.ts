import { settings } from '../core/settings';
import { h } from '../ui/dom';
import type { Room } from './room';

/** Tutor brain section of the settings dialog. */
export function tutorSettingsSection(el: HTMLElement, _room: Room) {
  el.append(
    h('div', { class: 'note' }, 'The tutor runs on a “brain”. Right now the scripted demo brain is used, which needs no AI at all.'),
  );
  void settings;
}

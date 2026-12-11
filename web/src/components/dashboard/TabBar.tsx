import { AudioLines, Bike, LayoutGrid, Lightbulb, MessagesSquare, Podcast, Search, Settings } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { BRAND_NAME } from '../../brand';
import { formatClockTime } from '../../utils/clockFormat';
import type { TabBarProps, TabId } from '../../dashboard/props';
import type { StringId } from '../../i18n/strings';
import { useT } from '../../i18n/translate';
import { useHold } from '../../hooks/useHold';
import { useTabsFit } from '../../hooks/useTabsFit';
import { tabPanelId } from '../AppTabs';
import PersonSwitcher from '../PersonSwitcher';
import ProblemsButton from '../ProblemsButton';
import SpotifyIcon from '../SpotifyIcon';
import NowPlaying from './NowPlaying';

// Dashboard, the home screen, sits in the middle, with the listening tabs before it (Podcasts, on a kiosk whose owner
// has NRK linked, after Spotify) and Bikes, on a kiosk countdown-server has bikes near, Messages, on a kiosk it has clips
// for, and Lights, on a kiosk that has any, after it. Settings is a tab too, but drawn as a cog by the person and the clock, so the others have room.
const TABS: readonly { id: TabId; label: StringId; icon: ReactNode }[] = [
  // Spotify's own logo in one colour, as its brand rules allow: white like the other tabs.
  { id: 'spotify', label: 'tabs.spotify', icon: <SpotifyIcon className="lucide" /> },
  { id: 'podcasts', label: 'tabs.podcasts', icon: <Podcast aria-hidden="true" className="lucide" /> },
  { id: 'dashboard', label: 'tabs.dashboard', icon: <LayoutGrid aria-hidden="true" className="lucide" /> },
  { id: 'bikes', label: 'tabs.bikes', icon: <Bike aria-hidden="true" className="lucide" /> },
  { id: 'messages', label: 'tabs.messages', icon: <MessagesSquare aria-hidden="true" className="lucide" /> },
  { id: 'lights', label: 'tabs.lights', icon: <Lightbulb aria-hidden="true" className="lucide" /> }
];

// Holding the clock this long opens the debug console; long enough that nobody opens it by accident.
const CLOCK_HOLD_MS = 2000;
const noop = () => {};

/**
 * The brand, the tabs, search, a warning while anything is wrong, Settings, the signed-in person and the clock, floating on the
 * Dashboard's photo; with `nowPlaying`, the song playing in a card under the clock.
 */
export default function TabBar({
  active,
  onSelect,
  person,
  onSearch,
  now,
  clockFormat,
  onSwitchPerson,
  onClockHold,
  hasPodcasts = false,
  hasLights = false,
  hasBikes = false,
  hasMessages = false,
  unreadMessages = 0,
  nowPlaying = null
}: Readonly<TabBarProps>) {
  const t = useT();
  const clockHold = useHold(onClockHold ?? noop, CLOCK_HOLD_MS);
  const { fits, barRef, brandRef, endRef, measureRef } = useTabsFit();
  const cogId = useId();
  const tabs = TABS.filter(
    tab =>
      (hasPodcasts || tab.id !== 'podcasts') &&
      (hasLights || tab.id !== 'lights') &&
      (hasBikes || tab.id !== 'bikes') &&
      (hasMessages || tab.id !== 'messages')
  );
  const badge = unreadMessages > 9 ? '9+' : String(unreadMessages);
  const face =
    person &&
    (person.pictureUrl ? <img src={person.pictureUrl} alt="" /> : person.name.trim().charAt(0).toUpperCase() || '?');
  return (
    <header ref={barRef} className="dashboard-bar shadowed">
      <div ref={brandRef} className="dashboard-brand">
        <span className="dashboard-brand-mark" aria-hidden="true">
          <AudioLines className="lucide" />
        </span>
        <span className="dashboard-brand-name">{BRAND_NAME}.</span>
      </div>
      <div className="dashboard-tabs-place">
        {/*
          Where the tabs don't all fit with their names, only the tab showing keeps its name and the others show their
          icon, their name still there for a screen reader.
        */}
        <div
          className="dashboard-tabs"
          role="tablist"
          aria-label={t('tabs.screens')}
          data-narrow={fits ? undefined : ''}
          aria-owns={cogId}
        >
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              className="dashboard-tab"
              aria-selected={tab.id === active}
              aria-controls={tabPanelId(tab.id)}
              onClick={() => onSelect(tab.id)}
            >
              {tab.icon}
              <span className="dashboard-tab-label">{t(tab.label)}</span>
              {tab.id === 'messages' && unreadMessages > 0 && (
                <span className="dashboard-tab-badge" aria-label={t('tabs.unread_messages', { count: unreadMessages })}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
        {/* The tabs with every name, drawn nowhere, to measure; the names are drawn by CSS so they are text only once. */}
        <div ref={measureRef} className="dashboard-tabs dashboard-tabs-measure" aria-hidden="true">
          {tabs.map(tab => (
            <span key={tab.id} className="dashboard-tab">
              {tab.icon}
              <span data-label={t(tab.label)} />
              {tab.id === 'messages' && unreadMessages > 0 && (
                <span className="dashboard-tab-badge" data-label={badge} />
              )}
            </span>
          ))}
        </div>
      </div>
      <div ref={endRef} className="dashboard-bar-end">
        {onSearch && (
          <button
            type="button"
            className="dashboard-icon-button dashboard-search"
            aria-label={t('tabs.choose_music')}
            onClick={onSearch}
          >
            <Search className="lucide" style={{ width: 26, height: 26 }} />
          </button>
        )}
        <ProblemsButton onDetails={onClockHold ?? undefined} />
        {/* The Settings tab, its name there for a screen reader, which hears it in the tab list (aria-owns). */}
        <button
          id={cogId}
          type="button"
          role="tab"
          className="dashboard-icon-button dashboard-cog"
          aria-selected={active === 'settings'}
          aria-controls={tabPanelId('settings')}
          onClick={() => onSelect('settings')}
        >
          <Settings aria-hidden="true" className="lucide" style={{ width: 28, height: 28 }} />
          <span className="dashboard-cog-label">{t('tabs.settings')}</span>
        </button>
        {person &&
          (onSwitchPerson ? (
            <PersonSwitcher className="dashboard-icon-button" onSwitch={onSwitchPerson}>
              <span className="dashboard-avatar">{face}</span>
            </PersonSwitcher>
          ) : (
            <span className="dashboard-avatar" role="img" aria-label={t('tabs.signed_in_as', { name: person.name })}>
              {face}
            </span>
          ))}
        <span className="dashboard-clock" {...(onClockHold && clockHold)}>
          <time>{formatClockTime(now, clockFormat)}</time>
        </span>
        {nowPlaying && <NowPlaying {...nowPlaying} />}
      </div>
    </header>
  );
}

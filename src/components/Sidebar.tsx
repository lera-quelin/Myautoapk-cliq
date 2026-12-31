import React from 'react';
import {
  BarChart3,
  CalendarClock,
  FileCode2,
  ListChecks,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import type { ApkAutomationConfig } from '../utils/types';
import { computeEstimatedDurationSec } from '../utils/workflowGenerator';

export type WorkspaceTab = 'dashboard' | 'editor' | 'files' | 'schedule';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  config: ApkAutomationConfig;
  issueCount: number;
  onResetDefaults: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Performance & Gains', icon: BarChart3 },
  { id: 'editor', label: 'Éditeur de Scénario', icon: ListChecks },
  { id: 'files', label: 'Fichiers GitHub', icon: FileCode2 },
  { id: 'schedule', label: 'Planification & Dépôt', icon: CalendarClock },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  config,
  issueCount,
  onResetDefaults,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const estimatedMin = Math.max(1, Math.round(computeEstimatedDurationSec(config) / 60));
  const formattedDuration =
    estimatedMin >= 1440
      ? `~${Math.round(estimatedMin / 1440)} j`
      : estimatedMin >= 120
        ? `~${Math.round(estimatedMin / 60)} h`
        : `~${estimatedMin} min`;

  const content = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-5 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 truncate">
              Myautoapp-apk
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fermer le menu latéral"
            className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Navigation principale" className="mt-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-7 border-t border-slate-200 pt-5 px-2 space-y-3">
          <h2 className="text-xs font-semibold text-slate-500">Résumé du Bot</h2>
          <dl className="space-y-2 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">Cible</dt>
              <dd className="font-mono text-slate-900 truncate max-w-[140px]" title={config.packageName}>
                {config.packageName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">Étapes</dt>
              <dd className="font-mono tabular-nums text-slate-900">{config.steps.length}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">Boucle vidéo</dt>
              <dd className="font-mono tabular-nums text-slate-900">{config.auditLoopCount.toLocaleString('fr-FR')}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">Durée totale</dt>
              <dd className="font-mono tabular-nums text-slate-900">{formattedDuration}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">Validation</dt>
              <dd className={`font-medium tabular-nums ${issueCount === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                {issueCount === 0 ? 'Prêt' : `${issueCount} alerte(s)`}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="border-t border-slate-200 pt-4 space-y-3">
        <div className="px-2 text-xs text-slate-500">
          <div className="font-medium text-slate-700 truncate">
            {config.repoOwner}/{config.repoName}
          </div>
          <div className="mt-0.5 truncate">API Android {config.androidApiLevel} · Cron {config.cronExpression}</div>
        </div>
        <button
          type="button"
          onClick={onResetDefaults}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Restaurer le modèle</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu de navigation">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">{content}</div>
        </div>
      )}
    </>
  );
}

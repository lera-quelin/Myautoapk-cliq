import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import type { GeneratedRepoFile } from '../utils/types';

interface RepoFilesViewerProps {
  files: GeneratedRepoFile[];
}

export function RepoFilesViewer({ files }: RepoFilesViewerProps) {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path ?? '');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      window.setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Clipboard fallback ignored safely
    }
  };

  const handleDownloadSingle = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop() || 'file.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const lineCount = activeFile ? activeFile.content.split('\n').length : 0;

  return (
    <section className="bento-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.05] px-6 py-4 dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white">
            Fichiers GitHub Actions générés
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-slate-400">
            Sources prêtes à être poussées sur <span className="font-mono text-zinc-700 dark:text-sky-300">lera-quelin/Myautoapk-cliq</span>.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-slate-400">
          {files.length} fichiers prêts
        </span>
      </div>

      {/* File tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-black/[0.05] bg-[#F8F8FA] px-5 py-2.5 dark:border-white/[0.07] dark:bg-[#141727]">
        {files.map((file) => {
          const active = activeFile?.path === file.path;
          return (
            <button
              key={file.path}
              type="button"
              onClick={() => setSelectedPath(file.path)}
              className={`rounded-full px-3.5 py-1.5 font-mono text-xs transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#111113] font-semibold text-white shadow-xs dark:bg-violet-600 dark:text-white'
                  : 'bg-white text-zinc-600 border border-black/[0.06] hover:text-[#111113] dark:border-white/10 dark:bg-[#1E2338] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {file.path}
            </button>
          );
        })}
      </div>

      {activeFile && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.05] bg-white px-6 py-3 dark:border-white/[0.07] dark:bg-[#181B2C]">
            <span className="text-xs text-zinc-600 dark:text-slate-300">{activeFile.description}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F6] px-3.5 py-1.5 text-xs font-medium text-[#111113] hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#232842] dark:text-slate-200 dark:hover:bg-[#2D3354] transition-colors whitespace-nowrap shrink-0"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-zinc-600 dark:text-sky-400" aria-hidden="true" />
                    <span>Copier</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-violet-600 dark:hover:bg-violet-500 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Télécharger</span>
              </button>
            </div>
          </div>

          <div className="bg-[#0A0E17]">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#0F1523] px-6 py-2 text-[11px] font-mono text-zinc-400">
              <span className="inline-flex items-center gap-2">
                <FileCode2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                <span>{activeFile.path}</span>
              </span>
              <span className="tabular-nums text-zinc-500">{lineCount} lignes</span>
            </div>
            <pre className="terminal-scroll max-h-[560px] overflow-auto px-6 py-4 font-mono text-xs leading-relaxed text-zinc-100">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}

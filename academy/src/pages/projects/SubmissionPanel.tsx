import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { InlineMarkdown } from '../../components/content/Markdown';
import { Icon } from '../../components/ui/Icon';
import type { Project } from '../../content/types';
import { renderInline } from '../../lib/markdown';
import { getProgress, useProgress } from '../../state';
import { imageToJpegDataUrl, writeSubmission } from './browserUtils';
import type { ProjectStatus } from './projectModel';
import { MAX_SCREENSHOTS, STATUS_LABEL, completionGate, dataUrlBytes, rubricProgress, validateRepoUrl } from './projectModel';
import { StatusPill } from './CatalogPage';

type SaveState = 'saved' | 'dirty' | 'saving';

export function SubmissionPanel({ project }: { project: Project }) {
  const snap = useProgress();
  const sub = snap.projects[project.id] as (typeof snap.projects)[string] | undefined;
  const uid = useId();

  const savedTechs = sub?.technologies ?? project.technologies;
  const [description, setDescription] = useState(sub?.description ?? '');
  const [repoUrl, setRepoUrl] = useState(sub?.repoUrl ?? '');
  const [techs, setTechs] = useState<string[]>(savedTechs);
  const [custom, setCustom] = useState('');
  const [repoTouched, setRepoTouched] = useState(false);
  const [shotError, setShotError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const repo = validateRepoUrl(repoUrl);
  const repoShown = repoTouched && repoUrl.trim() !== '' && !repo.ok;
  const rubric = rubricProgress(project, sub);
  const gate = completionGate(project, snap, { description, repoUrl });
  const status: ProjectStatus = (sub?.status ?? 'not-started') as ProjectStatus;

  /* ---- autosave the text fields (valid repo URLs only) ---- */
  const savedRepo = sub?.repoUrl ?? '';
  const dirty =
    description !== (sub?.description ?? '') ||
    techs.join('\n') !== savedTechs.join('\n') ||
    (repo.ok ? repo.url : repoUrl.trim() === '' ? '' : savedRepo) !== savedRepo;
  const [saveState, setSaveState] = useState<SaveState>('saved');
  useEffect(() => {
    if (!dirty) {
      setSaveState('saved');
      return;
    }
    setSaveState('dirty');
    const t = window.setTimeout(() => {
      setSaveState('saving');
      writeSubmission(project, {
        description,
        technologies: techs,
        repoUrl: repo.ok ? repo.url : repoUrl.trim() === '' ? undefined : getProgress().projects[project.id]?.repoUrl,
      });
    }, 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [description, repoUrl, techs, dirty]);

  const toggleTech = (t: string) => setTechs((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const addTech = () => {
    const t = custom.trim().slice(0, 60);
    if (t && !techs.some((x) => x.toLowerCase() === t.toLowerCase())) setTechs((cur) => [...cur, t]);
    setCustom('');
  };
  const allTechs = [...new Set([...project.technologies, ...techs])];

  const toggleRubric = (criterion: string, on: boolean) => {
    const cur = getProgress().projects[project.id]?.checklist ?? {};
    writeSubmission(project, { checklist: { ...cur, [criterion]: on } });
  };

  const addShots = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setShotError('');
    setBusy(true);
    const have = getProgress().projects[project.id]?.screenshots ?? [];
    const room = MAX_SCREENSHOTS - have.length;
    const next = [...have];
    const errors: string[] = [];
    if (files.length > room) errors.push(`Only ${MAX_SCREENSHOTS} screenshots are kept; ${files.length - Math.max(room, 0)} file(s) were skipped.`);
    for (const file of Array.from(files).slice(0, Math.max(room, 0))) {
      try {
        next.push(await imageToJpegDataUrl(file));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not read ${file.name}.`);
      }
    }
    if (next.length !== have.length) writeSubmission(project, { screenshots: next });
    setShotError(errors.join(' '));
    setBusy(false);
    if (fileInput.current) fileInput.current.value = '';
  };
  const removeShot = (i: number) => {
    const have = getProgress().projects[project.id]?.screenshots ?? [];
    writeSubmission(project, { screenshots: have.filter((_, j) => j !== i) });
  };

  const fields = () => ({
    description: description.trim(),
    technologies: techs,
    repoUrl: repo.ok ? repo.url : undefined,
  });

  const canSubmit = description.trim().length >= 20 && (repoUrl.trim() === '' || repo.ok);
  const submit = () => {
    if (!canSubmit) return;
    setRepoTouched(true);
    writeSubmission(project, { ...fields(), status: 'submitted' });
    setMessage({ tone: 'success', text: status === 'completed' ? 'Submission details updated. The project stays completed.' : 'Submitted. It now appears in your portfolio.' });
  };
  const complete = () => {
    setRepoTouched(true);
    if (!gate.ok) {
      setMessage({ tone: 'danger', text: 'Not completed yet. Finish the items listed under “Before you can complete this project”.' });
      return;
    }
    writeSubmission(project, { ...fields(), status: 'completed' });
    setMessage({ tone: 'success', text: 'Marked as completed. It is in your portfolio.' });
  };

  const shots = sub?.screenshots ?? [];

  return (
    <div className="stack-24">
      {/* ---- rubric ---- */}
      <section className="pj-section" aria-labelledby={`${uid}-rubric`}>
        <div className="pj-section-head">
          <h2 id={`${uid}-rubric`}>Rubric self-assessment</h2>
          <span className="muted num">
            {rubric.done}/{rubric.total} criteria · {rubric.points}/{rubric.totalPoints} points
          </span>
        </div>
        <p className="muted pj-lede">Tick a criterion only when you can point to the file, test or output in your repository that proves it. Completing the project requires all of them.</p>
        <ul className="pj-rubric">
          {project.rubric.map((r, i) => {
            const on = !!sub?.checklist[r.criterion];
            return (
              <li key={r.criterion} className="pj-check" data-done={on || undefined}>
                <label>
                  <input type="checkbox" checked={on} onChange={(e) => toggleRubric(r.criterion, e.target.checked)} aria-describedby={`${uid}-pts-${i}`} />
                  <InlineMarkdown className="pj-check-text" html={renderInline(r.criterion)} />
                </label>
                <span id={`${uid}-pts-${i}`} className="pill num">
                  {r.points} pt{r.points === 1 ? '' : 's'}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- stretch ---- */}
      {project.stretch.length > 0 && (
        <section className="pj-section" aria-labelledby={`${uid}-stretch`}>
          <div className="pj-section-head">
            <h2 id={`${uid}-stretch`}>Stretch goals</h2>
            <span className="muted">Optional; they do not affect completion</span>
          </div>
          <ul className="pj-list">
            {project.stretch.map((s) => (
              <li key={s}>
                <InlineMarkdown html={renderInline(s)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- submission ---- */}
      <section className="pj-section" aria-labelledby={`${uid}-submit`}>
        <div className="pj-section-head">
          <h2 id={`${uid}-submit`}>Submit your project</h2>
          <StatusPill status={status} />
        </div>

        <div className="pj-form">
          <label className="field">
            <span className="field-label">What did you build?</span>
            <textarea
              className="textarea"
              rows={5}
              value={description}
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Two or three sentences: the problem, your approach, what you would improve."
              aria-describedby={`${uid}-desc-hint`}
            />
            <span id={`${uid}-desc-hint`} className="field-hint num">
              {description.trim().length}/2000 · at least 20 characters. This text appears in your portfolio.
            </span>
          </label>

          <label className="field">
            <span className="field-label">GitHub repository URL</span>
            <input
              className="input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={repoUrl}
              placeholder="https://github.com/your-name/your-repo"
              aria-invalid={repoShown || undefined}
              aria-describedby={`${uid}-repo-msg`}
              onChange={(e) => setRepoUrl(e.target.value)}
              onBlur={() => setRepoTouched(true)}
            />
            <span id={`${uid}-repo-msg`} className={repoShown ? 'field-error' : 'field-hint'}>
              {repoShown && !repo.ok ? repo.message : 'Required to complete the project; optional to submit.'}
            </span>
          </label>

          <fieldset className="pj-fieldset">
            <legend className="field-label">Technologies you used</legend>
            <div className="pj-chips">
              {allTechs.map((t) => (
                <button key={t} type="button" className="chip" aria-pressed={techs.includes(t)} data-on={techs.includes(t) || undefined} onClick={() => toggleTech(t)}>
                  {techs.includes(t) && <Icon name="check" />}
                  {t}
                </button>
              ))}
            </div>
            <div className="row pj-addtech">
              <input
                className="input"
                aria-label="Add another technology"
                placeholder="Add another technology"
                value={custom}
                maxLength={60}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTech();
                  }
                }}
              />
              <button type="button" className="btn btn-secondary" onClick={addTech} disabled={!custom.trim()}>
                Add
              </button>
            </div>
          </fieldset>

          <div className="pj-fieldset">
            <div className="row row-wrap">
              <span className="field-label">Screenshots</span>
              <span className="muted num">
                {shots.length}/{MAX_SCREENSHOTS}
              </span>
            </div>
            <p className="field-hint">Images are resized in your browser to at most 1280 px and 500 KB each (JPEG), and stored only on this device.</p>
            {shots.length > 0 && (
              <ul className="pj-shots">
                {shots.map((src, i) => (
                  <li key={src.slice(-40) + i}>
                    <img src={src} alt={`Screenshot ${i + 1} of ${project.title}`} />
                    <div className="pj-shot-bar">
                      <span className="muted num">{Math.round(dataUrlBytes(src) / 1024)} KB</span>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeShot(i)} aria-label={`Remove screenshot ${i + 1}`}>
                        <Icon name="trash" />
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="row row-wrap">
              <input ref={fileInput} id={`${uid}-file`} className="sr-only" type="file" accept="image/*" multiple onChange={(e) => void addShots(e.target.files)} disabled={busy || shots.length >= MAX_SCREENSHOTS} />
              <label htmlFor={`${uid}-file`} className="btn btn-secondary" aria-disabled={busy || shots.length >= MAX_SCREENSHOTS}>
                <Icon name="upload" />
                {busy ? 'Processing…' : shots.length >= MAX_SCREENSHOTS ? 'Limit reached' : 'Add screenshots'}
              </label>
            </div>
            {shotError && (
              <p className="field-error" role="alert">
                {shotError}
              </p>
            )}
          </div>
        </div>

        <div className="pj-gate-box" data-ok={gate.ok || undefined}>
          <h3>{gate.ok ? 'Ready to complete' : 'Before you can complete this project'}</h3>
          <ul className="pj-gate">
            {gate.items.map((it) => (
              <li key={it.key} data-met={it.met || undefined}>
                <Icon name={it.met ? 'check-circle' : 'x-circle'} />
                <span>
                  <strong>{it.label}</strong>
                  {!it.met && it.fix && <span className="pj-gate-fix"> {it.fix}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="pj-actions row row-wrap">
          <button type="button" className="btn btn-secondary" onClick={submit} disabled={!canSubmit}>
            {status === 'not-started' || status === 'in-progress' ? 'Submit project' : 'Update submission'}
          </button>
          <button type="button" className="btn btn-primary" onClick={complete} aria-disabled={!gate.ok} data-blocked={!gate.ok || undefined} disabled={status === 'completed' && !dirty}>
            <Icon name="check" />
            {status === 'completed' ? 'Save completed project' : 'Mark as completed'}
          </button>
          <span className="spacer" />
          <span className="muted pj-savestate" role="status" aria-live="polite">
            {saveState === 'dirty' ? 'Unsaved changes…' : saveState === 'saving' ? 'Saving…' : sub ? `Saved · ${STATUS_LABEL[status].toLowerCase()}` : 'Nothing saved yet'}
          </span>
        </div>
        {!canSubmit && <p className="field-hint">Submitting needs a description of 20+ characters and, if you add one, a valid GitHub URL.</p>}
        {message && (
          <p className="status-line" data-tone={message.tone} role="status">
            <Icon name={message.tone === 'success' ? 'check-circle' : 'alert'} />
            <span>
              {message.text}{' '}
              {message.tone === 'success' && (
                <Link to="/projects/portfolio" className="link-btn">
                  View portfolio
                </Link>
              )}
            </span>
          </p>
        )}
      </section>
    </div>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import type { DecisionCategory } from '@whatif/contracts';
import { DECISION_LIMITS, decisionCategorySchema } from '@whatif/validation';
import { Alert, Button, Card, TextField } from '@/components/ui';
import { applyFieldErrors, generalMessage } from '@/features/auth/forms';
import { DraftWithAi } from '../ai/AiParts';
import { decisionsApi } from './api';
import { useTemplates } from '../inputs/queries';
import { CATEGORY_BLURB, CATEGORY_LABEL } from './labels';
import { decisionKey } from './queries';

const formSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Give the decision a title')
    .max(DECISION_LIMITS.titleMax, 'Title is too long'),
  description: z.string().trim().max(DECISION_LIMITS.descriptionMax, 'Description is too long'),
  category: decisionCategorySchema,
  targetDecisionDate: z.string(),
  options: z.array(z.object({ name: z.string().trim().max(DECISION_LIMITS.nameMax, 'Name is too long') })),
});
type FormValues = z.infer<typeof formSchema>;

const CATEGORIES = Object.keys(CATEGORY_LABEL) as DecisionCategory[];
const BLANK = [{ name: '' }, { name: '' }];

export function NewDecisionScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: '',
      description: '',
      category: 'CAREER',
      targetDecisionDate: '',
      options: [],
    },
  });
  const options = useFieldArray({ control: form.control, name: 'options' });
  const category = useWatch({ control: form.control, name: 'category' });
  const templates = useTemplates();
  const suggestions = (c: DecisionCategory) => {
    const names = templates.data?.templates.find((t) => t.category === c)?.defaultOptionNames ?? [];
    return names.length > 0 ? names.map((name) => ({ name })) : BLANK;
  };
  // Fill the template's suggestions once they arrive, unless the user already started typing options.
  const seeded = useRef(false);
  useEffect(() => {
    if (templates.data && !seeded.current && !form.formState.dirtyFields.options) {
      seeded.current = true;
      options.replace(suggestions(form.getValues('category')));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates.data]);
  const create = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: (v: FormValues) =>
      decisionsApi.create({
        title: v.title,
        description: v.description || undefined,
        category: v.category,
        targetDecisionDate: v.targetDecisionDate || null,
        options: v.options.map((o) => o.name).filter((n) => n !== ''),
      }),
    onSuccess: (d) => {
      qc.setQueryData(decisionKey(d.id), d);
      void qc.invalidateQueries({ queryKey: ['decisions'] });
      navigate(`/app/decisions/${d.id}`);
    },
  });
  const errors = form.formState.errors;
  const message = create.error ? generalMessage(create.error) : null;

  function pickCategory(c: DecisionCategory) {
    form.setValue('category', c);
    // Only swap the starter list if the user hasn't customised it.
    if (!form.formState.dirtyFields.options) options.replace(suggestions(c));
  }

  /** An AI draft only fills the form; the user still reviews, edits and presses Create. */
  function applyDraft(d: { title: string; category: DecisionCategory; options: string[] }) {
    seeded.current = true;
    form.setValue('title', d.title, { shouldDirty: true });
    form.setValue('category', d.category, { shouldDirty: true });
    options.replace(d.options.map((name) => ({ name })));
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link to="/app" className="text-sm font-medium text-brand-700 underline">
          ← Your decisions
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">New decision</h1>
      </div>
      <DraftWithAi onDraft={applyDraft} />
      <form onSubmit={form.handleSubmit((v) => create.mutate(v))} noValidate className="space-y-6">
        {message && <Alert tone="error">{message}</Alert>}
        <fieldset>
          <legend className="text-sm font-medium">What kind of decision is it?</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {CATEGORIES.map((c) => (
              <label
                key={c}
                className={`flex min-h-11 cursor-pointer flex-col rounded-card border p-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50 ${category === c ? 'border-brand-700' : 'border-line bg-surface'}`}
              >
                <input
                  type="radio"
                  value={c}
                  checked={category === c}
                  onChange={() => pickCategory(c)}
                  className="sr-only"
                />
                <span className="font-semibold">{CATEGORY_LABEL[c]}</span>
                <span className="text-sm text-ink-700">{CATEGORY_BLURB[c]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Card className="space-y-4">
          <TextField
            label="Title"
            placeholder="e.g. Should I change careers?"
            error={errors.title?.message}
            {...form.register('title')}
          />
          <TextField
            label="Description (optional)"
            error={errors.description?.message}
            hint="What’s the situation, in a sentence or two?"
            {...form.register('description')}
          />
          <TextField
            label="Target decision date (optional)"
            type="date"
            error={errors.targetDecisionDate?.message}
            {...form.register('targetDecisionDate')}
          />
        </Card>
        <Card>
          <h2 className="text-base font-semibold">Options</h2>
          <p className="mt-1 text-sm text-ink-700">
            The alternatives you’re choosing between. These come from the {CATEGORY_LABEL[category]} template
            as suggestions — rename, remove or add your own. You’ll need at least two to start exploring.
          </p>
          <ul className="mt-4 space-y-3">
            {options.fields.map((f, i) => (
              <li key={f.id} className="flex items-end gap-2">
                <div className="flex-1">
                  <TextField
                    label={`Option ${i + 1}`}
                    error={errors.options?.[i]?.name?.message}
                    {...form.register(`options.${i}.name`)}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Remove option ${i + 1}`}
                  onClick={() => options.remove(i)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          {options.fields.length < DECISION_LIMITS.maxActiveOptions && (
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              onClick={() => options.append({ name: '' })}
            >
              Add option
            </Button>
          )}
        </Card>
        <div className="flex gap-3">
          {/* wait for the template's suggested options, or a fast submit would create a decision with none */}
          <Button type="submit" loading={create.isPending} disabled={templates.isPending}>
            Create decision
          </Button>
          <Link
            to="/app"
            className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold text-ink-700 hover:bg-surface"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

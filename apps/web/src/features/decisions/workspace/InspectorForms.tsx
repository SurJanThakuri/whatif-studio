import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { DecisionDto, FactorDto, OptionDto } from '@whatif/contracts';
import { DECISION_LIMITS } from '@whatif/validation';
import { ApiError } from '@/lib/api';
import { Alert, Button, ConfirmDialog, SelectField, TextField } from '@/components/ui';
import { applyFieldErrors, generalMessage } from '@/features/auth/forms';
import { decisionsApi } from '../api';
import { useDecision, useDecisionWrite } from '../queries';

const nameField = z.string().trim().min(1, 'Enter a name').max(DECISION_LIMITS.nameMax, 'Name is too long');
const descField = z.string().trim().max(DECISION_LIMITS.descriptionMax, 'Description is too long');

/** Shown when another tab/device changed the same item. The user's input stays on screen until they choose. */
function ConflictNotice({ id, error }: { id: string; error: unknown }) {
  const { refetch, isFetching } = useDecision(id);
  if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') return null;
  return (
    <Alert tone="error">
      {error.message}{' '}
      <button
        type="button"
        className="font-semibold underline"
        disabled={isFetching}
        onClick={() => void refetch()}
      >
        Load the latest version
      </button>{' '}
      (your edits here will be replaced).
    </Alert>
  );
}

function FormShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <h2 className="hidden text-base font-semibold lg:block">{title}</h2>
      {children}
    </div>
  );
}

// ---------------- decision ----------------

const decisionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Give the decision a title')
    .max(DECISION_LIMITS.titleMax, 'Title is too long'),
  description: descField,
  targetDecisionDate: z.string(),
  reviewAt: z.string(),
});
type DecisionValues = z.infer<typeof decisionSchema>;

export function DecisionForm({ decision, readOnly }: { decision: DecisionDto; readOnly: boolean }) {
  const form = useForm<DecisionValues>({
    resolver: zodResolver(decisionSchema),
    defaultValues: {
      title: decision.title,
      description: decision.description,
      targetDecisionDate: decision.targetDecisionDate ?? '',
      reviewAt: decision.reviewAt ?? '',
    },
  });
  const save = useDecisionWrite(decision.id, (v: DecisionValues) =>
    decisionsApi.update(decision.id, {
      version: decision.version,
      title: v.title,
      description: v.description,
      targetDecisionDate: v.targetDecisionDate || null,
      reviewAt: v.reviewAt || null,
    }),
  );
  const e = form.formState.errors;
  return (
    <FormShell title="Decision details">
      <form
        onSubmit={form.handleSubmit((v) =>
          save.mutate(v, {
            onError: (err) => applyFieldErrors(err, form.setError),
            onSuccess: (d) =>
              form.reset({
                title: d.title,
                description: d.description,
                targetDecisionDate: d.targetDecisionDate ?? '',
                reviewAt: d.reviewAt ?? '',
              }),
          }),
        )}
        noValidate
        className="space-y-4"
      >
        <ConflictNotice id={decision.id} error={save.error} />
        {save.error &&
          !(save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT') &&
          generalMessage(save.error) && <Alert tone="error">{generalMessage(save.error)}</Alert>}
        <fieldset disabled={readOnly} className="space-y-4">
          <TextField label="Title" error={e.title?.message} {...form.register('title')} />
          <TextField label="Description" error={e.description?.message} {...form.register('description')} />
          <TextField
            label="Target decision date"
            type="date"
            error={e.targetDecisionDate?.message}
            {...form.register('targetDecisionDate')}
          />
          <TextField
            label="Review date"
            type="date"
            hint="When you’d like to look back at how this turned out."
            error={e.reviewAt?.message}
            {...form.register('reviewAt')}
          />
        </fieldset>
        {!readOnly && (
          <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
            Save changes
          </Button>
        )}
      </form>
    </FormShell>
  );
}

// ---------------- option ----------------

const optionSchema = z.object({ name: nameField, description: descField });
type OptionValues = z.infer<typeof optionSchema>;

export function OptionForm({
  decision,
  option,
  readOnly,
  onDone,
}: {
  decision: DecisionDto;
  option: OptionDto;
  readOnly: boolean;
  onDone: () => void;
}) {
  const form = useForm<OptionValues>({
    resolver: zodResolver(optionSchema),
    defaultValues: { name: option.name, description: option.description },
  });
  const save = useDecisionWrite(decision.id, (v: OptionValues) =>
    decisionsApi.updateOption(decision.id, option.id, { version: option.version, ...v }),
  );
  const remove = useDecisionWrite(decision.id, () => decisionsApi.archiveOption(decision.id, option.id));
  const [confirm, setConfirm] = useState(false);
  const e = form.formState.errors;
  return (
    <FormShell title="Option">
      <form
        onSubmit={form.handleSubmit((v) =>
          save.mutate(v, {
            onError: (err) => applyFieldErrors(err, form.setError),
            onSuccess: (d) => {
              const o = d.options.find((x) => x.id === option.id);
              if (o) form.reset({ name: o.name, description: o.description });
            },
          }),
        )}
        noValidate
        className="space-y-4"
      >
        <ConflictNotice id={decision.id} error={save.error} />
        {save.error &&
          !(save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT') &&
          generalMessage(save.error) && <Alert tone="error">{generalMessage(save.error)}</Alert>}
        <fieldset disabled={readOnly} className="space-y-4">
          <TextField label="Name" error={e.name?.message} {...form.register('name')} />
          <TextField
            label="Description"
            hint="What does choosing this look like?"
            error={e.description?.message}
            {...form.register('description')}
          />
        </fieldset>
        {!readOnly && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
              Save option
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirm(true)}>
              Remove option
            </Button>
          </div>
        )}
      </form>
      <ConfirmDialog
        open={confirm}
        title={`Remove “${option.name}”?`}
        body="It’s removed from this decision’s list of options. It is archived, not erased, so anything already calculated with it stays intact."
        confirmLabel="Remove option"
        busy={remove.isPending}
        error={remove.error ? remove.error.message : null}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              setConfirm(false);
              onDone();
            },
          })
        }
      />
    </FormShell>
  );
}

// ---------------- factor ----------------

const factorSchema = z.object({
  name: nameField,
  description: descField,
  factorType: z.enum(['NUMERIC', 'QUALITATIVE', 'BOOLEAN', 'DATE', 'TEXT']),
  weight: z
    .string()
    .refine(
      (v) =>
        v === '' || (/^\d+$/.test(v) && +v >= DECISION_LIMITS.weightMin && +v <= DECISION_LIMITS.weightMax),
      `Use a whole number from ${DECISION_LIMITS.weightMin} to ${DECISION_LIMITS.weightMax}, or leave blank`,
    ),
  direction: z.enum(['', 'HIGHER_IS_BETTER', 'LOWER_IS_BETTER']),
});
type FactorValues = z.infer<typeof factorSchema>;
const factorValues = (f: FactorDto): FactorValues => ({
  name: f.name,
  description: f.description,
  factorType: f.factorType,
  weight: f.weight?.toString() ?? '',
  direction: f.direction ?? '',
});

export function FactorForm({
  decision,
  factor,
  readOnly,
  onDone,
}: {
  decision: DecisionDto;
  factor: FactorDto;
  readOnly: boolean;
  onDone: () => void;
}) {
  const form = useForm<FactorValues>({
    resolver: zodResolver(factorSchema),
    defaultValues: factorValues(factor),
  });
  const save = useDecisionWrite(decision.id, (v: FactorValues) =>
    decisionsApi.updateFactor(decision.id, factor.id, {
      version: factor.version,
      name: v.name,
      description: v.description,
      factorType: v.factorType,
      weight: v.weight === '' ? null : Number(v.weight),
      direction: v.direction === '' ? null : v.direction,
    }),
  );
  const remove = useDecisionWrite(decision.id, () => decisionsApi.removeFactor(decision.id, factor.id));
  const [confirm, setConfirm] = useState(false);
  const e = form.formState.errors;
  return (
    <FormShell title="Factor">
      <form
        onSubmit={form.handleSubmit((v) =>
          save.mutate(v, {
            onError: (err) => applyFieldErrors(err, form.setError),
            onSuccess: (d) => {
              const f = d.factors.find((x) => x.id === factor.id);
              if (f) form.reset(factorValues(f));
            },
          }),
        )}
        noValidate
        className="space-y-4"
      >
        <ConflictNotice id={decision.id} error={save.error} />
        {save.error &&
          !(save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT') &&
          generalMessage(save.error) && <Alert tone="error">{generalMessage(save.error)}</Alert>}
        <fieldset disabled={readOnly} className="space-y-4">
          <TextField label="Name" error={e.name?.message} {...form.register('name')} />
          <TextField label="Description" error={e.description?.message} {...form.register('description')} />
          <SelectField label="Type" error={e.factorType?.message} {...form.register('factorType')}>
            <option value="QUALITATIVE">Qualitative (rated by you)</option>
            <option value="NUMERIC">Numeric</option>
            <option value="BOOLEAN">Yes / no</option>
            <option value="DATE">Date</option>
            <option value="TEXT">Text</option>
          </SelectField>
          <TextField
            label="Importance to you (1–10)"
            inputMode="numeric"
            hint="Your own preference — not a measurement. Leave blank if unsure."
            error={e.weight?.message}
            {...form.register('weight')}
          />
          <SelectField label="Better when" error={e.direction?.message} {...form.register('direction')}>
            <option value="">Not specified</option>
            <option value="HIGHER_IS_BETTER">Higher is better</option>
            <option value="LOWER_IS_BETTER">Lower is better</option>
          </SelectField>
        </fieldset>
        {!readOnly && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
              Save factor
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirm(true)}>
              Delete factor
            </Button>
          </div>
        )}
      </form>
      <ConfirmDialog
        open={confirm}
        title={`Delete “${factor.name}”?`}
        body="This factor is permanently removed from the decision."
        confirmLabel="Delete factor"
        busy={remove.isPending}
        error={remove.error ? remove.error.message : null}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              setConfirm(false);
              onDone();
            },
          })
        }
      />
    </FormShell>
  );
}

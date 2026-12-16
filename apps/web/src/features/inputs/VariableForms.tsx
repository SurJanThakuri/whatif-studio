import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { VariableDto } from '@whatif/contracts';
import { INPUT_LIMITS, VARIABLE_DATA_TYPES, parseDecimal } from '@whatif/validation';
import { Alert, Button, ConfirmDialog, SelectField, TextField } from '@/components/ui';
import { applyFieldErrors, generalMessage } from '@/features/auth/forms';
import { ApiError } from '@/lib/api';
import { inputsApi } from './api';
import { useVariableWrite, useVariables } from './queries';

const TYPE_LABEL: Record<(typeof VARIABLE_DATA_TYPES)[number], string> = {
  MONEY: 'Money',
  DECIMAL: 'Number (decimal)',
  INTEGER: 'Whole number',
  PERCENT: 'Percent',
  BOOLEAN: 'Yes / no',
  DATE: 'Date',
  TEXT: 'Text',
};
const NUMERIC = new Set(['MONEY', 'DECIMAL', 'INTEGER', 'PERCENT']);

const bound = z
  .string()
  .trim()
  .refine((v) => v === '' || parseDecimal(v) !== null, 'Use a plain number, or leave blank');
const base = {
  label: z.string().trim().min(1, 'Enter a label').max(INPUT_LIMITS.labelMax, 'Label is too long'),
  description: z.string().trim().max(INPUT_LIMITS.helpMax, 'Help text is too long'),
  unit: z.string().trim().max(INPUT_LIMITS.unitMax, 'Unit is too long'),
  required: z.boolean(),
  minValue: bound,
  maxValue: bound,
};

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <h2 className="hidden text-base font-semibold lg:block">{title}</h2>
      {children}
    </div>
  );
}

function Checkbox({
  label,
  hint,
  ...rest
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <input type="checkbox" className="mt-1 size-5" {...rest} />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-ink-500">{hint}</span>}
      </span>
    </label>
  );
}

// ---------- edit ----------

const editSchema = z.object(base);
type EditValues = z.infer<typeof editSchema>;

export function VariableForm({
  decisionId,
  variable,
  readOnly,
  onDone,
}: {
  decisionId: string;
  variable: VariableDto;
  readOnly: boolean;
  onDone: () => void;
}) {
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      label: variable.label,
      description: variable.description,
      unit: variable.unit ?? '',
      required: variable.required,
      minValue: variable.minValue ?? '',
      maxValue: variable.maxValue ?? '',
    },
  });
  const { refetch, isFetching } = useVariables(decisionId);
  const save = useVariableWrite(decisionId, (v: EditValues) =>
    inputsApi.updateVariable(decisionId, variable.id, {
      version: variable.version,
      label: v.label,
      description: v.description,
      unit: v.unit || null,
      required: v.required,
      ...(NUMERIC.has(variable.dataType)
        ? { minValue: v.minValue || null, maxValue: v.maxValue || null }
        : {}),
    }),
  );
  const remove = useVariableWrite(decisionId, () => inputsApi.archiveVariable(decisionId, variable.id));
  const [confirm, setConfirm] = useState(false);
  const e = form.formState.errors;
  const conflict = save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT';
  const general = save.error && !conflict ? generalMessage(save.error) : null;

  return (
    <Shell title="Input details">
      <dl className="rounded-lg bg-canvas p-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-ink-500">Type</dt>
          <dd>
            {TYPE_LABEL[variable.dataType]}
            {variable.currencyCode ? ` (${variable.currencyCode})` : ''}
          </dd>
        </div>
        <div className="mt-1 flex justify-between gap-3">
          <dt className="text-ink-500">Source</dt>
          <dd>
            {variable.sourceKind === 'TEMPLATE_DEFAULT'
              ? 'From the decision template'
              : variable.sourceKind === 'AI_SUGGESTED'
                ? 'Suggested'
                : 'Added by you'}
          </dd>
        </div>
        <div className="mt-1 flex justify-between gap-3">
          <dt className="text-ink-500">Applies to</dt>
          <dd>{variable.perOption ? 'Each option separately' : 'The whole decision'}</dd>
        </div>
      </dl>
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit((v) =>
          save.mutate(v, {
            onError: (err) => applyFieldErrors(err, form.setError),
            onSuccess: () => form.reset(v),
          }),
        )}
      >
        {conflict && (
          <Alert tone="error">
            This input was changed elsewhere.{' '}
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
        )}
        {general && <Alert tone="error">{general}</Alert>}
        <fieldset disabled={readOnly} className="space-y-4">
          <TextField label="Label" error={e.label?.message} {...form.register('label')} />
          <TextField label="Help text" error={e.description?.message} {...form.register('description')} />
          <TextField
            label="Unit"
            hint="For example “per month” or “months”."
            error={e.unit?.message}
            {...form.register('unit')}
          />
          {NUMERIC.has(variable.dataType) && (
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Minimum"
                inputMode="decimal"
                error={e.minValue?.message}
                {...form.register('minValue')}
              />
              <TextField
                label="Maximum"
                inputMode="decimal"
                error={e.maxValue?.message}
                {...form.register('maxValue')}
              />
            </div>
          )}
          <Checkbox
            label="Required for calculation"
            hint="Calculation stays blocked until this has a known value."
            {...form.register('required')}
          />
        </fieldset>
        {!readOnly && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
              Save input
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirm(true)}>
              Remove input
            </Button>
          </div>
        )}
      </form>
      <ConfirmDialog
        open={confirm}
        title={`Remove “${variable.label}”?`}
        body="It stops appearing in this decision and no longer counts toward readiness. The value you entered is kept out of the way, not erased."
        confirmLabel="Remove input"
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
    </Shell>
  );
}

// ---------- create ----------

const createSchema = z.object({ ...base, dataType: z.enum(VARIABLE_DATA_TYPES), perOption: z.boolean() });
type CreateValues = z.infer<typeof createSchema>;

export function NewVariableForm({ decisionId, onDone }: { decisionId: string; onDone: () => void }) {
  const form = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      label: '',
      description: '',
      unit: '',
      required: false,
      minValue: '',
      maxValue: '',
      dataType: 'MONEY',
      perOption: false,
    },
  });
  const type = form.watch('dataType');
  const create = useVariableWrite(decisionId, (v: CreateValues) =>
    inputsApi.createVariable(decisionId, {
      label: v.label,
      description: v.description || undefined,
      dataType: v.dataType,
      unit: v.unit || null,
      required: v.required,
      perOption: v.perOption,
      ...(NUMERIC.has(v.dataType) ? { minValue: v.minValue || null, maxValue: v.maxValue || null } : {}),
    }),
  );
  const e = form.formState.errors;
  const general = create.error ? generalMessage(create.error) : null;
  return (
    <Shell title="Add an input">
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit((v) =>
          create.mutate(v, { onError: (err) => applyFieldErrors(err, form.setError), onSuccess: onDone }),
        )}
      >
        {general && <Alert tone="error">{general}</Alert>}
        <TextField
          label="Label"
          placeholder="e.g. Commute time"
          error={e.label?.message}
          {...form.register('label')}
        />
        <SelectField
          label="Type"
          hint="The type can’t be changed later."
          error={e.dataType?.message}
          {...form.register('dataType')}
        >
          {VARIABLE_DATA_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </SelectField>
        <TextField label="Unit (optional)" error={e.unit?.message} {...form.register('unit')} />
        <TextField
          label="Help text (optional)"
          error={e.description?.message}
          {...form.register('description')}
        />
        {NUMERIC.has(type) && (
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Minimum"
              inputMode="decimal"
              error={e.minValue?.message}
              {...form.register('minValue')}
            />
            <TextField
              label="Maximum"
              inputMode="decimal"
              error={e.maxValue?.message}
              {...form.register('maxValue')}
            />
          </div>
        )}
        <Checkbox label="Different for each option" {...form.register('perOption')} />
        <Checkbox label="Required for calculation" {...form.register('required')} />
        <Button type="submit" loading={create.isPending}>
          Add input
        </Button>
      </form>
    </Shell>
  );
}

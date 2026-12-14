import {FieldType, type Field} from '@airtable/blocks/interface/models';
import type {Kind} from '../logic/query';

export function resultConfig(field: Field) {
  const config = field.config;
  if (config.type === FieldType.FORMULA || config.type === FieldType.ROLLUP)
    return config.options.result ?? config;
  return config;
}
export function kind(field: Field): Kind {
  switch (resultConfig(field).type) {
    case FieldType.MULTIPLE_SELECTS:
    case FieldType.SINGLE_SELECT:
      return 'select';
    case FieldType.CHECKBOX:
      return 'checkbox';
    case FieldType.DATE:
    case FieldType.DATE_TIME:
    case FieldType.CREATED_TIME:
    case FieldType.LAST_MODIFIED_TIME:
      return 'date';
    case FieldType.NUMBER:
    case FieldType.CURRENCY:
    case FieldType.PERCENT:
    case FieldType.COUNT:
    case FieldType.DURATION:
    case FieldType.RATING:
    case FieldType.AUTO_NUMBER:
      return 'number';
    case FieldType.MULTIPLE_RECORD_LINKS:
      return 'linkedRecord';
    case FieldType.MULTIPLE_LOOKUP_VALUES:
      return 'link';
    default:
      return 'text';
  }
}
export function choices(field: Field): {id: string; name: string}[] {
  const config = resultConfig(field);
  if (config.type === FieldType.SINGLE_SELECT || config.type === FieldType.MULTIPLE_SELECTS)
    return config.options.choices;
  return [];
}

export function editorKind(field: Field) {
  switch (field.type) {
    case FieldType.SINGLE_LINE_TEXT:
      return 'text';
    case FieldType.MULTILINE_TEXT:
      return 'longText';
    case FieldType.NUMBER:
      return 'number';
    case FieldType.CURRENCY:
      return 'currency';
    case FieldType.PERCENT:
      return 'percent';
    case FieldType.DATE:
      return 'date';
    case FieldType.CHECKBOX:
      return 'checkbox';
    case FieldType.SINGLE_SELECT:
      return 'single';
    case FieldType.MULTIPLE_SELECTS:
      return 'multi';
    case FieldType.MULTIPLE_RECORD_LINKS:
      return 'linkedRecord';
    default:
      return null;
  }
}
export function expandsOnEdit(field: Field) {
  return [
    FieldType.SINGLE_COLLABORATOR,
    FieldType.MULTIPLE_COLLABORATORS,
    FieldType.MULTIPLE_ATTACHMENTS,
  ].some((t) => t === field.type);
}

export function formatSum(field: Field, sum: number): string {
  const config = resultConfig(field);
  const options = config.options;
  const precision = options && 'precision' in options ? options.precision : undefined;
  const formatted = sum.toLocaleString(undefined, {
    style: config.type === FieldType.PERCENT ? 'percent' : 'decimal',
    minimumFractionDigits: precision,
    maximumFractionDigits: precision ?? 8,
  });
  if (config.type === FieldType.CURRENCY) return (config.options.symbol ?? '') + formatted;
  return config.type === FieldType.DURATION ? formatted + ' s' : formatted;
}

export function isTextColumn(field: Field) {
  const type = resultConfig(field).type;
  return [
    FieldType.SINGLE_LINE_TEXT,
    FieldType.MULTILINE_TEXT,
    FieldType.RICH_TEXT,
    FieldType.EMAIL,
    FieldType.URL,
    FieldType.PHONE_NUMBER,
  ].some((candidate) => candidate === type);
}

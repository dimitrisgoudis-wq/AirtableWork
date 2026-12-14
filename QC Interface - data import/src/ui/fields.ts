import {FieldType} from '@airtable/blocks/interface/models';
import {Type, AlignLeft, Hash, Coins, Percent, CalendarDays, SquareCheck, CircleChevronDown,
  Tags, Link2, Search, FunctionSquare, Sigma, UserRound, Paperclip, Clock, ListOrdered,
  AtSign, Star, Phone, Globe, SquareMousePointer, Barcode, Sparkles} from 'lucide-react';

const presentation = {
  [FieldType.SINGLE_LINE_TEXT]: [Type, 200],
  [FieldType.MULTILINE_TEXT]: [AlignLeft, 260], [FieldType.RICH_TEXT]: [AlignLeft, 260],
  [FieldType.NUMBER]: [Hash, 120], [FieldType.CURRENCY]: [Coins, 140],
  [FieldType.PERCENT]: [Percent, 100], [FieldType.DATE]: [CalendarDays, 120],
  [FieldType.DATE_TIME]: [CalendarDays, 180], [FieldType.CHECKBOX]: [SquareCheck, 80],
  [FieldType.SINGLE_SELECT]: [CircleChevronDown, 160], [FieldType.MULTIPLE_SELECTS]: [Tags, 200],
  [FieldType.MULTIPLE_RECORD_LINKS]: [Link2, 200], [FieldType.MULTIPLE_LOOKUP_VALUES]: [Search, 200],
  [FieldType.FORMULA]: [FunctionSquare, 200], [FieldType.ROLLUP]: [Sigma, 160],
  [FieldType.SINGLE_COLLABORATOR]: [UserRound, 160], [FieldType.MULTIPLE_COLLABORATORS]: [UserRound, 200],
  [FieldType.MULTIPLE_ATTACHMENTS]: [Paperclip, 180], [FieldType.AUTO_NUMBER]: [ListOrdered, 100],
  [FieldType.COUNT]: [Hash, 100], [FieldType.CREATED_BY]: [UserRound, 160],
  [FieldType.LAST_MODIFIED_BY]: [UserRound, 160], [FieldType.CREATED_TIME]: [Clock, 180],
  [FieldType.LAST_MODIFIED_TIME]: [Clock, 180], [FieldType.EMAIL]: [AtSign, 200],
  [FieldType.RATING]: [Star, 120], [FieldType.URL]: [Globe, 200], [FieldType.DURATION]: [Clock, 120],
  [FieldType.PHONE_NUMBER]: [Phone, 160], [FieldType.BUTTON]: [SquareMousePointer, 140],
  [FieldType.BARCODE]: [Barcode, 160], [FieldType.AI_TEXT]: [Sparkles, 200],
} as const;

export function fieldPresentation(type: FieldType) {
  return type in presentation ? presentation[type as keyof typeof presentation] : [Type, 200] as const;
}

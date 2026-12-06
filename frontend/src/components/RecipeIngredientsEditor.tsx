import type { ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { t } from '../i18n';
import { formatCompactNumber } from '../lib/compactNumber';
import {
  chosenProductName,
  ingredientAmountLabel,
  ingredientMacros,
  otherVariants,
  type IngredientDraft,
  type IngredientVariant,
} from '../lib/recipeIngredient';
import {
  SECTION_DROP_PREFIX,
  SECTION_NAME_MAX_LENGTH,
  groupBySection,
  sectionHeading,
  type IngredientSection,
  type SectionGroup,
} from '../lib/ingredientSections';

const SUGGESTIONS_ID = 'ingredient-section-suggestions';
const CARD_CLASS = 'bg-surface-container-low rounded-[22px] px-4';

interface RecipeIngredientsEditorProps {
  ingredients: IngredientDraft[];
  sections: IngredientSection[];
  duplicateSectionIds: Set<string>;
  footer: ReactNode;
  onMove: (activeKey: string, overId: string | null) => void;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  onConfirmEstimate: (index: number) => void;
  onSwapVariant: (index: number, variant: IngredientVariant) => void;
  onCorrectEstimate: (index: number) => void;
  onAdd: (sectionId: string | null) => void;
  onSplit: () => void;
  onAddSection: () => void;
  onRenameSection: (sectionId: string, name: string) => void;
  onRemoveSection: (sectionId: string) => void;
  addButtonClass: string;
}

export function RecipeIngredientsEditor(props: RecipeIngredientsEditorProps) {
  const { ingredients, sections, footer, onMove, onAdd, onSplit, onAddSection, addButtonClass } = props;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => onMove(String(active.id), over ? String(over.id) : null);
  const groups = groupBySection(ingredients, sections);
  const sectioned = sections.length > 0;

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={ingredients.map(ingredient => ingredient.key ?? '')} strategy={verticalListSortingStrategy}>
        {sectioned ? (
          <>
            <datalist id={SUGGESTIONS_ID}>
              {t('recipeForm.sectionSuggestions').split('|').map(suggestion => <option key={suggestion} value={suggestion} />)}
            </datalist>
            {groups.map((group, number) => (
              <SectionBlock key={group.section?.id} group={group} number={number + 1} {...props} />
            ))}
            {ingredients.length > 0 && <div className={CARD_CLASS}>{footer}</div>}
            <button type="button" onClick={onAddSection} className={addButtonClass}>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
              {t('recipeForm.addSection')}
            </button>
          </>
        ) : (
          <>
            {ingredients.length > 0 && (
              <div className={CARD_CLASS}>
                <IngredientRows group={groups[0]} {...props} />
                <div className="border-t border-outline-variant/10">{footer}</div>
              </div>
            )}
            <button type="button" onClick={() => onAdd(null)} className={addButtonClass}>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
              {t('recipeForm.addIngredient')}
            </button>
            <button
              type="button"
              onClick={onSplit}
              className="self-center h-10 px-4 rounded-full text-sm font-semibold text-primary flex items-center gap-1.5 hover:bg-primary/10 transition-colors"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">splitscreen</span>
              {t('recipeForm.splitIngredients')}
            </button>
          </>
        )}
      </SortableContext>
    </DndContext>
  );
}

interface SectionBlockProps extends RecipeIngredientsEditorProps {
  group: SectionGroup<IngredientDraft>;
  number: number;
}

function SectionBlock(props: SectionBlockProps) {
  const { group, number, duplicateSectionIds, onAdd, onRenameSection, onRemoveSection } = props;
  const section = group.section as IngredientSection;
  const label = section.name.trim() || t('recipeForm.sectionFallback', { number });
  const duplicate = duplicateSectionIds.has(section.id);
  const errorId = `section-error-${section.id}`;
  const named = section.name.trim() !== '';
  const colon = named && sectionHeading(section.name) !== section.name.trim();

  return (
    <div className={`flex flex-col gap-1.5 ${number > 1 ? 'mt-4' : ''}`}>
      <div className="flex items-center gap-1 pl-1">
        <label className={`flex flex-1 min-w-0 h-10 items-center rounded-xl px-2 -ml-2 border-[1.5px] ${duplicate ? 'border-error' : 'border-transparent'} focus-within:border-primary font-headline font-bold text-[15px] text-on-surface cursor-text`}>
          <span className="inline-grid min-w-0 max-w-full">
            <span aria-hidden="true" className={`col-start-1 row-start-1 invisible whitespace-pre overflow-hidden ${named ? '' : 'font-medium'}`}>
              {section.name || t('recipeForm.sectionPlaceholder')}
            </span>
            <input
              type="text"
              autoComplete="off"
              list={SUGGESTIONS_ID}
              value={section.name}
              maxLength={SECTION_NAME_MAX_LENGTH}
              onChange={e => onRenameSection(section.id, e.target.value)}
              placeholder={t('recipeForm.sectionPlaceholder')}
              aria-label={t('recipeForm.sectionName', { number })}
              aria-invalid={duplicate || undefined}
              aria-describedby={duplicate ? errorId : undefined}
              className="col-start-1 row-start-1 w-full min-w-0 p-0 bg-transparent outline-hidden caret-primary placeholder:font-medium placeholder:text-on-surface-variant/60"
            />
          </span>
          {colon && <span aria-hidden="true" className="shrink-0">:</span>}
        </label>
        <button
          type="button"
          onClick={() => onRemoveSection(section.id)}
          aria-label={t('recipeForm.removeSection', { name: label })}
          className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant/70 hover:bg-surface-container-high hover:text-on-surface transition-colors shrink-0"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">delete</span>
        </button>
      </div>
      {duplicate && (
        <p id={errorId} role="alert" className="px-1 -mt-1 text-xs font-semibold text-error">{t('recipeForm.sectionDuplicate')}</p>
      )}
      <div className={CARD_CLASS}>
        {group.items.length > 0 ? <IngredientRows {...props} /> : <EmptySectionDrop sectionId={section.id} />}
        <button
          type="button"
          onClick={() => onAdd(section.id)}
          aria-label={t('recipeForm.addIngredientTo', { name: label })}
          className="w-full h-12 border-t border-outline-variant/10 flex items-center gap-1.5 text-sm font-semibold text-primary"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
          {t('recipeForm.addIngredient')}
        </button>
      </div>
    </div>
  );
}

function EmptySectionDrop({ sectionId }: { sectionId: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${SECTION_DROP_PREFIX}${sectionId}` });
  return (
    <p
      ref={setNodeRef}
      className={`my-3 rounded-2xl border border-dashed px-3 py-4 text-center text-sm transition-colors ${isOver ? 'border-primary bg-primary/10 text-on-surface' : 'border-outline-variant/30 text-on-surface-variant'}`}
    >
      {t('recipeForm.sectionEmpty')}
    </p>
  );
}

interface IngredientRowsProps extends RecipeIngredientsEditorProps {
  group: SectionGroup<IngredientDraft>;
}

function IngredientRows({ group, ...handlers }: IngredientRowsProps) {
  return (
    <ul>
      {group.items.map(({ ingredient, index }) => (
        <SortableIngredient key={ingredient.key} ingredient={ingredient} index={index} {...handlers} />
      ))}
    </ul>
  );
}

interface SortableIngredientProps extends RecipeIngredientsEditorProps {
  ingredient: IngredientDraft;
  index: number;
}

function SortableIngredient({ ingredient, index, onEdit, onRemove, onConfirmEstimate, onCorrectEstimate, onSwapVariant }: SortableIngredientProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: ingredient.key ?? '' });
  const kcal = ingredientMacros(ingredient).kcal;
  const product = ingredient.product;
  const productName = chosenProductName(ingredient);
  const variants = otherVariants(ingredient);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative border-t border-outline-variant/10 first:border-t-0 ${isDragging ? 'z-10 -mx-4 px-4 rounded-2xl bg-surface-container shadow-ambient ring-2 ring-primary' : ''}`}
    >
      <div className="flex items-center gap-1 min-h-[56px]">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t('recipeForm.moveIngredient', { name: ingredient.name })}
          className="w-8 h-10 -ml-2 rounded-full flex items-center justify-center shrink-0 touch-none [-webkit-touch-callout:none] cursor-grab active:cursor-grabbing"
        >
          <span aria-hidden="true" className="grid grid-cols-2 gap-[2px]">
            {Array.from({ length: 6 }, (_, dot) => (
              <span key={dot} className={`w-[3px] h-[3px] rounded-full ${isDragging ? 'bg-primary' : 'bg-on-surface-variant/70'}`} />
            ))}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onEdit(index)}
          aria-label={t(product ? 'recipeIngredients.edit' : 'recipeForm.chooseProduct', { name: ingredient.name })}
          className="flex flex-1 min-w-0 items-center gap-3 py-2 text-left"
        >
          <span className="flex flex-col flex-1 min-w-0">
            <span className="text-[15px] font-medium text-on-surface truncate">{ingredient.name}</span>
            {!product && (
              <span className="flex items-center gap-1 text-xs font-semibold text-error mt-0.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">error</span>
                <span className="truncate">{t('recipeForm.chooseProduct', { name: ingredient.name })}</span>
              </span>
            )}
            {product && (productName || kcal > 0) && (
              <span className="flex items-center min-w-0 text-xs text-on-surface-variant mt-0.5">
                {productName
                  ? <span className="truncate">{productName}</span>
                  : <span className="shrink-0 tabular-nums">{formatCompactNumber(kcal)} kcal</span>}
              </span>
            )}
          </span>
          <span className="text-[13px] font-semibold text-on-surface-variant tabular-nums shrink-0">
            {ingredientAmountLabel(ingredient)}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onRemove(index)}
          aria-label={t('recipeForm.removeIngredient', { name: ingredient.name })}
          className="w-10 h-10 -mr-2.5 rounded-full flex items-center justify-center text-on-surface-variant/70 hover:bg-surface-container-high hover:text-on-surface transition-colors shrink-0"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
      {!ingredient.estimated && variants.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pb-3 -mt-1">
          <span className="flex items-center gap-1 mr-0.5 text-xs font-semibold text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">swap_horiz</span>
            {t('recipeForm.swapVariant')}
          </span>
          {variants.map(variant => (
            <button
              key={variant.product.id ?? variant.label}
              type="button"
              onClick={() => onSwapVariant(index, variant)}
              aria-label={t('recipeForm.swapVariantFor', { name: ingredient.name, variant: variant.label })}
              className="h-9 max-w-[11rem] px-4 rounded-full bg-surface-container-high text-on-surface text-xs font-bold truncate active:scale-95 transition-transform"
            >
              {variant.label}
            </button>
          ))}
        </div>
      )}
      {ingredient.estimated && product && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 -mt-1">
          <span className="flex flex-1 min-w-[160px] items-center gap-1 text-xs font-semibold text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-macro-fat">auto_awesome</span>
            {t('recipeForm.estimatedProduct')}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onConfirmEstimate(index)}
              aria-label={t('recipeForm.estimateConfirmFor', { name: ingredient.name })}
              className="h-9 px-4 rounded-full bg-primary text-on-primary text-xs font-bold active:scale-95 transition-transform"
            >
              {t('recipeForm.estimateConfirm')}
            </button>
            <button
              type="button"
              onClick={() => onCorrectEstimate(index)}
              aria-label={t('recipeForm.estimateCorrectFor', { name: ingredient.name })}
              className="h-9 px-4 rounded-full bg-surface-container-high text-on-surface text-xs font-bold active:scale-95 transition-transform"
            >
              {t('recipeForm.estimateCorrect')}
            </button>
          </span>
        </div>
      )}
    </li>
  );
}

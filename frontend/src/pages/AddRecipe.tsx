import { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAppData } from '../lib/AppDataContext';
import { api, ApiError, type Product, type RecipeSummary } from '../lib/apiClient';
import { useBarcodeLookup } from '../lib/useBarcodeLookup';
import { missingProductMessage } from '../lib/barcodeLookup';
import {
  defaultIngredientAmount,
  ingredientsWithoutProduct,
  recipeMacrosPerPortion,
  supportedIngredientUnit,
  swappedQuantity,
  type IngredientDraft,
  type IngredientQuantity,
  type IngredientVariant,
} from '../lib/recipeIngredient';
import { BarcodeLookupPending } from '../components/BarcodeLookupPending';
import { LazyBarcodeScanner } from '../components/LazyBarcodeScanner';
import { IngredientSearch } from '../components/IngredientSearch';
import { IngredientAmountScreen } from '../components/IngredientAmountScreen';
import { NewProductSheet, type NewProductDraft } from '../components/NewProductSheet';
import { OvenField } from '../components/OvenField';
import { appliance, ovenMinutes, ovenMode, ovenPayload, ovenTemperature, type Appliance, type OvenMode } from '../lib/oven';
import { t } from '../i18n';
import { useCloseOnBack } from '../lib/backNavigation';
import { RecipePhotoSheet } from '../components/RecipePhotoSheet';
import { RecipePhotoFocusSheet } from '../components/RecipePhotoFocusSheet';
import { RecipePhotoViewer } from '../components/RecipePhotoViewer';
import {
  imagePosition,
  makeMainImage,
  MAX_RECIPE_IMAGES,
  newRecipeImage,
  recipeImages,
  type RecipeImage,
} from '../lib/recipeImage';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { RecipeStepsEditor } from '../components/RecipeStepsEditor';
import { RecipeIngredientsEditor } from '../components/RecipeIngredientsEditor';
import {
  arrangeBySection,
  duplicateSectionIds,
  ingredientSectionName,
  moveIngredient,
  newSection,
  removeSection,
  sectionsFromIngredients,
  splitIntoSections,
  withIngredientKey,
  type IngredientSection,
} from '../lib/ingredientSections';
import { newStepDraft, stepTitle, stepsOfRecipe, stepsPayload, type RecipeStepDraft } from '../lib/recipeSteps';
import { resizeRecipePhoto } from '../lib/recipePhoto';
import { formatCompactNumber } from '../lib/compactNumber';
import { AMOUNT_LIMITS, RECIPE_LIMITS, isPositiveWithinLimit } from '../lib/inputLimits';
import { UnitInput } from '../components/FormFields';
import { FIELD_CLASS, LABEL_CLASS, SECTION_LABEL_CLASS } from '../lib/formStyles';
import { isWebLink, RECIPE_SOURCE_MAX_LENGTH } from '../lib/recipeSource';
import { macroTextClass } from '../lib/macroColors';
import {
  estimatedProductPayload,
  estimatedProductPrefill,
  importedRecipeDraft,
  isImportedRecipe,
  isImportJobRecipe,
  needsCreating,
} from '../lib/recipeImport';

interface AmountTarget {
  product: Product;
  index: number | null;
}

interface RecipeDraft {
  name: string;
  prepTime: string;
  ovenTemperature: string;
  ovenMinutes: string;
  ovenMode: OvenMode | null;
  appliance: Appliance | null;
  portions: string;
  images: RecipeImage[];
  ingredients: IngredientDraft[];
  sections?: IngredientSection[];
  instructions: RecipeStepDraft[];
  sourceUrl: string;
}

function draftSnapshot(draft: RecipeDraft): string {
  const sections = draft.sections ?? [];
  const sectionName = (ingredient: IngredientDraft) => sections.find(section => section.id === ingredient.sectionId)?.name ?? null;
  return JSON.stringify([
    draft.name,
    draft.prepTime,
    draft.ovenTemperature,
    draft.ovenMinutes,
    draft.ovenMode,
    usesOven(draft) ? draft.appliance ?? 'OVEN' : null,
    draft.portions,
    draft.images.map(({ url, focus_x, focus_y }) => [url, focus_x, focus_y]),
    draft.ingredients.map(ingredient => [ingredient.name, ingredient.amount, ingredient.unit, ingredient.product?.id ?? null, sectionName(ingredient)]),
    sections.map(section => section.name),
    draft.instructions.map(step => [step.name, step.text]),
    draft.sourceUrl.trim(),
  ]);
}

function usesOven(draft: RecipeDraft): boolean {
  return draft.ovenTemperature !== '' || draft.ovenMinutes !== '' || draft.ovenMode !== null || draft.appliance !== null;
}

const EMPTY_DRAFT: RecipeDraft = { name: '', prepTime: '', ovenTemperature: '', ovenMinutes: '', ovenMode: null, appliance: null, portions: '', images: [], ingredients: [], instructions: [], sourceUrl: '' };

export default function AddRecipe() {
  const { id } = useParams();
  const isEditMode = !!id;
  const navigate = useNavigate();
  const location = useLocation();
  const { user, upsertRecipe } = useAppData();
  const [imported] = useState<RecipeDraft | null>(() => {
    const importedRecipe = (location.state as { importedRecipe?: unknown } | null)?.importedRecipe;
    return !isEditMode && isImportedRecipe(importedRecipe) ? importedRecipeDraft(importedRecipe, number => t('recipeForm.sectionFallback', { number })) : null;
  });
  const [importJob] = useState(() => {
    const job = (location.state as { importJob?: unknown } | null)?.importJob;
    return imported && isImportJobRecipe(job) ? job : null;
  });
  const [isDismissing, setIsDismissing] = useState(false);
  const initial = imported ?? EMPTY_DRAFT;

  const [name, setName] = useState(initial.name);
  const [prepTime, setPrepTime] = useState(initial.prepTime);
  const [ovenTemperatureInput, setOvenTemperatureInput] = useState(initial.ovenTemperature);
  const [ovenMinutesInput, setOvenMinutesInput] = useState(initial.ovenMinutes);
  const [ovenModeInput, setOvenModeInput] = useState<OvenMode | null>(initial.ovenMode);
  const [applianceInput, setApplianceInput] = useState<Appliance>(initial.appliance ?? 'OVEN');
  const [ovenEnabled, setOvenEnabled] = useState(usesOven(initial));
  const ovenTemperatureValue = ovenEnabled ? ovenTemperatureInput : '';
  const ovenMinutesValue = ovenEnabled ? ovenMinutesInput : '';
  const applianceValue = ovenEnabled ? applianceInput : null;
  const ovenModeValue = applianceValue === 'OVEN' ? ovenModeInput : null;
  const [portions, setPortions] = useState(initial.portions);
  const [images, setImages] = useState<RecipeImage[]>(initial.images);

  const [baseMacros, setBaseMacros] = useState({ kcal: 0, p: 0, f: 0, c: 0 });

  const [initialList] = useState(() => sectionsFromIngredients(initial.ingredients));
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(initialList.ingredients);
  const [sections, setSections] = useState<IngredientSection[]>(initialList.sections);
  const [addSectionId, setAddSectionId] = useState<string | null>(null);
  const [sectionToDelete, setSectionToDelete] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<RecipeStepDraft[]>(initial.instructions);
  const [sourceUrl, setSourceUrl] = useState(initial.sourceUrl);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(() => (isEditMode ? null : draftSnapshot(EMPTY_DRAFT)));

  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(isEditMode);
  const [showIngredientSearch, setShowIngredientSearch] = useState(false);
  const [productTarget, setProductTarget] = useState<number | null>(null);
  const [amountTarget, setAmountTarget] = useState<AmountTarget | null>(null);
  const [newProduct, setNewProduct] = useState<NewProductDraft | null>(null);
  const [correctedIndex, setCorrectedIndex] = useState<number | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [stepToDelete, setStepToDelete] = useState<number | null>(null);
  const [ingredientToDelete, setIngredientToDelete] = useState<number | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [showPhotoSheet, setShowPhotoSheet] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [editedImage, setEditedImage] = useState<number | null>(null);
  const [viewedImage, setViewedImage] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isUploadingPhoto = uploadingCount > 0;
  const missingProducts = ingredientsWithoutProduct(ingredients).length > 0;
  const hasUnsavedChanges = savedSnapshot !== null
    && draftSnapshot({ name, prepTime, ovenTemperature: ovenTemperatureValue, ovenMinutes: ovenMinutesValue, ovenMode: ovenModeValue, appliance: applianceValue, portions, images, ingredients, sections, instructions, sourceUrl }) !== savedSnapshot;

  const closeIngredientSearch = () => {
    setShowIngredientSearch(false);
    setProductTarget(null);
  };

  useCloseOnBack(hasUnsavedChanges && !showLeaveConfirm && !isSaving && !isUploadingPhoto && viewedImage === null, () => setShowLeaveConfirm(true));
  useCloseOnBack(showIngredientSearch, closeIngredientSearch);
  useCloseOnBack(amountTarget !== null, () => setAmountTarget(null));

  useEffect(() => {
    async function loadEditData() {
      if (!isEditMode || !id) return;

      try {
        const recipe = await api.recipes.getById(id);
        if (!recipe || recipe.own === false) {
          navigate(recipe ? `/recipe/${id}` : '/recipes', { replace: true });
          return;
        }

        const list = sectionsFromIngredients<IngredientDraft>((recipe.ingredients ?? []).map((ingredient: IngredientDraft) => ({
          id: ingredient.id,
          name: ingredient.name,
          amount: Number(ingredient.amount),
          unit: ingredient.unit,
          product: ingredient.product ?? null,
          section: ingredient.section ?? null,
        })));
        const loaded: RecipeDraft = {
          name: recipe.name,
          prepTime: recipe.prep_time ? recipe.prep_time.toString() : '',
          ovenTemperature: ovenTemperature(recipe.oven_temperature)?.toString() ?? '',
          ovenMinutes: ovenMinutes(recipe.oven_time)?.toString() ?? '',
          ovenMode: ovenMode(recipe.oven_mode),
          appliance: appliance(recipe.appliance),
          portions: recipe.portions ? recipe.portions.toString() : '1',
          images: recipeImages(recipe),
          instructions: stepsOfRecipe(recipe).map(step => newStepDraft(step)),
          ingredients: list.ingredients,
          sections: list.sections,
          sourceUrl: recipe.source_url ?? '',
        };
        setName(loaded.name);
        setPrepTime(loaded.prepTime);
        setOvenTemperatureInput(loaded.ovenTemperature);
        setOvenMinutesInput(loaded.ovenMinutes);
        setOvenModeInput(loaded.ovenMode);
        setApplianceInput(loaded.appliance ?? 'OVEN');
        setOvenEnabled(usesOven(loaded));
        setPortions(loaded.portions);
        setImages(loaded.images);
        setInstructions(loaded.instructions);
        setSourceUrl(loaded.sourceUrl);
        setIngredients(list.ingredients);
        setSections(list.sections);
        setBaseMacros({ kcal: recipe.kcal, p: recipe.protein, f: recipe.fat, c: recipe.carbs });
        setSavedSnapshot(draftSnapshot(loaded));
        const firstWithoutProduct = loaded.ingredients.findIndex(ingredient => !ingredient.product);
        if (firstWithoutProduct >= 0) {
          setProductTarget(firstWithoutProduct);
          setShowIngredientSearch(true);
        }
      } catch (err) {
        console.error('Error loading recipe:', err);
        navigate('/recipes', { replace: true });
      } finally {
        setIsLoading(false);
      }
    }
    loadEditData();
  }, [id, isEditMode, navigate]);

  const openAmount = (product: Product) => setAmountTarget({ product, index: productTarget });

  const chooseProductFor = (index: number) => {
    setProductTarget(index);
    setShowIngredientSearch(true);
  };

  const chooseCreatedOrExistingProduct = (product: Product) => {
    setNewProduct(null);
    openAmount(product);
  };

  const confirmEstimate = (index: number) => {
    setIngredients(previous => previous.map((ingredient, i) => (i === index ? { ...ingredient, estimated: false } : ingredient)));
  };

  const swapVariant = (index: number, variant: IngredientVariant) => {
    setIngredients(previous => previous.map((ingredient, i) => (i === index
      ? { ...ingredient, ...swappedQuantity(ingredient, variant), name: variant.name || ingredient.name, product: variant.product, estimated: false }
      : ingredient)));
  };

  const handleCorrectedProduct = (index: number, product: Product) => {
    setCorrectedIndex(null);
    setNewProduct(null);
    setIngredients(previous => previous.map((ingredient, i) => {
      if (i !== index) return ingredient;
      const unit = supportedIngredientUnit(product, ingredient.unit);
      const quantity = unit ? { amount: ingredient.amount, unit } : defaultIngredientAmount(product);
      return { ...ingredient, ...quantity, product, estimated: false };
    }));
  };

  const handleAmountSubmit = ({ amount, unit }: IngredientQuantity) => {
    if (!amountTarget) return;
    const { product, index } = amountTarget;
    if (index === null) {
      const added = withIngredientKey<IngredientDraft>({ product, name: product.name, amount, unit, sectionId: addSectionId });
      setIngredients(previous => arrangeBySection([...previous, added], sections));
    } else {
      setIngredients(previous => previous.map((ingredient, i) => (
        i !== index ? ingredient
          : ingredient.product ? { ...ingredient, amount, unit }
          : { ...ingredient, product, name: product.name, amount, unit }
      )));
    }
    setAmountTarget(null);
    closeIngredientSearch();
  };

  const barcodeLookup = useBarcodeLookup();

  const handleBarCode = (barCode: string) => {
    setShowScanner(false);
    barcodeLookup.lookUp(barCode, {
      onFound: openAmount,
      onMissing: prefill => setNewProduct({ barCode, prefill, message: t(missingProductMessage(prefill), { code: barCode }) }),
      onError: () => alert(t('scanner.lookupFailed')),
    });
  };

  const handlePhotosPicked = async (files: File[]) => {
    setShowPhotoSheet(false);
    const accepted = files.slice(0, Math.max(0, MAX_RECIPE_IMAGES - images.length));
    setPhotoError(accepted.length < files.length ? t('recipeForm.photoLimit', { count: MAX_RECIPE_IMAGES }) : null);
    setUploadingCount(accepted.length);
    for (const file of accepted) {
      try {
        const url = await api.recipes.uploadImage(await resizeRecipePhoto(file));
        setImages(current => (current.length < MAX_RECIPE_IMAGES ? [...current, newRecipeImage(url)] : current));
      } catch (err) {
        console.error('Error uploading recipe photo:', err);
        setPhotoError(err instanceof ApiError ? err.message : t('recipeForm.photoFailed'));
      } finally {
        setUploadingCount(count => count - 1);
      }
    }
  };

  const removeImage = (index: number) => {
    setPhotoError(null);
    setEditedImage(null);
    if (images.length <= 1) setViewedImage(null);
    setImages(current => current.filter((_, i) => i !== index));
  };

  const replaceImage = (index: number, image: RecipeImage) =>
    images.map((current, i) => (i === index ? image : current));

  const handleClose = () => {
    if (hasUnsavedChanges) setShowLeaveConfirm(true);
    else navigate(-1);
  };

  const sendRecipe = (payload: Record<string, unknown>): Promise<RecipeSummary> => {
    if (isEditMode && id) return api.recipes.update(id, payload);
    if (importJob) return api.recipeImports.saveRecipe(importJob.id, importJob.index, payload);
    return api.recipes.create(payload);
  };

  const handleSaveRecipe = async () => {
    if (!user || !name.trim() || isUploadingPhoto || missingProducts) return;
    setIsSaving(true);
    setSaveError(null);

    const created = new Map<Product, Product>();
    try {
      const missing = new Set(ingredients.map(ingredient => ingredient.product).filter(needsCreating));
      const results = await Promise.allSettled([...missing].map(async product => {
        created.set(product, await api.products.create(estimatedProductPayload(product)));
      }));
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
      const ready = ingredients.map(ingredient => {
        const saved = ingredient.product ? created.get(ingredient.product) : undefined;
        return saved ? { ...ingredient, product: saved, estimated: false } : ingredient;
      });

      const portionCount = parseFloat(portions) || 1;
      const calculated = recipeMacrosPerPortion(ingredients, portionCount);

      const recipePayload = {
        name: name.trim(),
        kcal: calculated.kcal > 0 ? calculated.kcal : baseMacros.kcal,
        protein: calculated.protein > 0 ? calculated.protein : baseMacros.p,
        fat: calculated.fat > 0 ? calculated.fat : baseMacros.f,
        carbs: calculated.carbs > 0 ? calculated.carbs : baseMacros.c,
        images,
        prep_time: parseInt(prepTime) || 0,
        ...ovenPayload(ovenTemperatureValue, ovenMinutesValue, ovenModeValue, applianceValue),
        portions: portionCount,
        source_url: sourceUrl.trim() || null,
        ...stepsPayload(instructions),
        ingredients: ready.map(ing => {
          const section = ingredientSectionName(ing, sections, number => t('recipeForm.sectionFallback', { number }));
          return {
            name: ing.name,
            amount: ing.amount,
            unit: ing.unit,
            ...(section ? { section } : {}),
            product: { id: ing.product?.id },
          };
        })
      };

      upsertRecipe(await sendRecipe(recipePayload));
      navigate(-1);
    } catch (err) {
      setIngredients(current => current.map(ingredient => {
        const saved = ingredient.product ? created.get(ingredient.product) : undefined;
        return saved ? { ...ingredient, product: saved, estimated: false } : ingredient;
      }));
      setSaveError(t('recipeForm.saveFailed', { message: err instanceof Error ? err.message : '' }));
      setIsSaving(false);
    }
  };

  const handleDismissImport = async () => {
    if (!importJob) return;
    setIsDismissing(true);
    setSaveError(null);
    try {
      await api.recipeImports.dismissRecipe(importJob.id, importJob.index);
      navigate('/recipes', { replace: true, state: { dismissedImport: importJob } });
    } catch (err) {
      setSaveError(t('recipeForm.dismissImportFailed', { message: err instanceof Error ? err.message : '' }).trim());
      setIsDismissing(false);
    }
  };

  const openAddIngredient = (sectionId: string | null) => {
    setAddSectionId(sectionId);
    setShowIngredientSearch(true);
  };

  const applySections = (list: { sections: IngredientSection[]; ingredients: IngredientDraft[] }) => {
    setSections(list.sections);
    setIngredients(list.ingredients);
  };

  const handleRemoveSection = (sectionId: string) => {
    if (ingredients.some(ingredient => ingredient.sectionId === sectionId)) setSectionToDelete(sectionId);
    else applySections(removeSection({ sections, ingredients }, sectionId));
  };

  const handleAddStep = () => {
    setInstructions([...instructions, newStepDraft()]);
  };

  const handleDeleteStepConfirm = (index: number) => {
    const newInst = [...instructions];
    newInst.splice(index, 1);
    setInstructions(newInst);
    setStepToDelete(null);
  };

  const portionsInvalid = portions.trim() !== '' && !isPositiveWithinLimit(portions, AMOUNT_LIMITS.portion);
  const sectionFallback = (number: number) => t('recipeForm.sectionFallback', { number });
  const duplicateSections = duplicateSectionIds(ingredients, sections, sectionFallback);
  const sourceUrlInvalid = sourceUrl.trim() !== '' && !isWebLink(sourceUrl);
  const saveDisabled = !name.trim() || !hasUnsavedChanges || isSaving || isUploadingPhoto || missingProducts || portionsInvalid
    || duplicateSections.size > 0 || sourceUrlInvalid;
  const perPortion = recipeMacrosPerPortion(ingredients, parseFloat(portions.replace(',', '.')) || 1);
  const addFieldClass = 'w-full h-[52px] rounded-2xl border border-dashed border-outline-variant/20 bg-surface-container-low text-on-surface-variant flex items-center justify-center gap-1.5 text-sm font-semibold active:scale-[0.98] transition-transform disabled:opacity-50';

  return (
    <div className="bg-surface font-body text-on-surface min-h-screen pb-10 flex flex-col">
      <header className="sticky top-0 w-full z-40 bg-surface pt-safe">
        <div className="h-16 max-w-xl mx-auto px-3 flex items-center gap-1.5">
          <button onClick={handleClose} aria-label={t('recipe.close')} className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container active:bg-surface-container-high transition-colors">
            <span aria-hidden="true" className="material-symbols-outlined">close</span>
          </button>
          <h1 className="flex-1 min-w-0 truncate font-headline font-extrabold text-[22px] tracking-tight text-on-surface">{t(isEditMode ? 'recipeForm.editTitle' : 'recipeForm.newTitle')}</h1>
          <button
            onClick={handleSaveRecipe}
            disabled={saveDisabled}
            className="h-10 px-5 shrink-0 rounded-full bg-primary text-on-primary font-bold text-sm active:scale-95 transition-transform disabled:bg-surface-container-highest disabled:text-on-surface-variant/60 disabled:active:scale-100"
          >
            {isSaving ? t('recipeForm.saving') : t('recipeForm.save')}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-1 flex flex-col gap-4">
        {imported && (
          <div className="flex items-center gap-2 bg-surface-container-low rounded-2xl pl-4 pr-1.5 py-1.5">
            <p role="status" className="flex-1 min-w-0 py-1.5 text-sm font-semibold text-on-surface">{t('recipeForm.importedHint')}</p>
            {importJob && (
              <button
                type="button"
                onClick={handleDismissImport}
                disabled={isDismissing || isSaving}
                className="h-10 px-4 shrink-0 rounded-full text-sm font-bold text-error hover:bg-error/10 active:scale-95 transition-transform disabled:opacity-50"
              >
                {t('recipeForm.dismissImport')}
              </button>
            )}
          </div>
        )}

        {!isEditMode && !imported && (
          <button
            type="button"
            onClick={() => navigate('/import-recipe')}
            className="self-start flex items-center gap-1.5 px-1 text-sm font-medium text-on-surface-variant"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary">document_scanner</span>
            {t('recipeForm.importQuestion')}
            <span className="font-bold text-primary">{t('recipeForm.importAction')}</span>
          </button>
        )}

        {saveError && (
          <p role="alert" className="text-sm font-semibold text-error bg-error/10 rounded-2xl px-4 py-3">{saveError}</p>
        )}

        {isLoading && (
          <div className="absolute inset-0 bg-surface/80 backdrop-blur-xs z-50 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></div>
          </div>
        )}
        <section className="flex flex-col gap-2">
          {images.length === 0 && uploadingCount === 0 ? (
            <button
              type="button"
              onClick={() => setShowPhotoSheet(true)}
              aria-label={t('recipeForm.photoAdd')}
              className="w-full h-[120px] bg-surface-container-low rounded-[22px] border border-dashed border-outline-variant/20 flex flex-col items-center justify-center gap-1 text-on-surface-variant active:scale-[0.98] transition-transform"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[26px]">add_a_photo</span>
              <span className="font-semibold text-sm">{t('recipeForm.photoAdd')}</span>
              <span className="text-xs text-on-surface-variant/80">{t('recipeForm.photoLimitHint', { count: MAX_RECIPE_IMAGES })}</span>
            </button>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2.5">
                {images.map((image, index) => (
                  <div key={image.url} className={`relative aspect-[4/3] overflow-hidden bg-surface-container-low ${index === 0 ? 'col-span-3 rounded-[22px]' : 'rounded-2xl'}`}>
                    <button
                      type="button"
                      onClick={() => setViewedImage(index)}
                      aria-label={t('recipePhotoViewer.open', { index: index + 1 })}
                      className="absolute inset-0 w-full h-full active:scale-[0.97] transition-transform"
                    >
                      <img src={image.url} alt="" className="w-full h-full object-cover" style={{ objectPosition: imagePosition(image) }} />
                    </button>
                    {index === 0 ? (
                      <span className="dark absolute bottom-2 left-2 h-6 px-2 flex items-center gap-1 rounded-lg bg-black/60 backdrop-blur-md text-white/90 text-[11.5px] font-semibold pointer-events-none">
                        <span aria-hidden="true" className="material-symbols-outlined text-[13px] text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>star</span>
                        {t('recipeForm.photoMain')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setImages(current => makeMainImage(current, index))}
                        aria-label={t('recipeForm.photoMakeMain', { index: index + 1 })}
                        className="dark absolute top-1 left-1 w-8 h-8 flex items-center justify-center rounded-full bg-black/55 backdrop-blur-md text-white active:scale-90 transition-transform"
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">star</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label={t('recipeForm.photoRemove', { index: index + 1 })}
                      className="dark absolute top-1 right-1 w-8 h-8 flex items-center justify-center rounded-full bg-black/55 backdrop-blur-md text-white active:scale-90 transition-transform"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                  </div>
                ))}
                {Array.from({ length: uploadingCount }, (_, index) => (
                  <div key={`uploading-${index}`} className={`aspect-[4/3] bg-surface-container-low ${images.length === 0 && index === 0 ? 'col-span-3 rounded-[22px]' : 'rounded-2xl'} flex flex-col items-center justify-center gap-1.5`}>
                    <span className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                    <span className="text-[11px] font-semibold text-on-surface-variant text-center px-1">{t('recipeForm.photoUploading')}</span>
                  </div>
                ))}
                {images.length + uploadingCount < MAX_RECIPE_IMAGES && (
                  <button
                    type="button"
                    onClick={() => setShowPhotoSheet(true)}
                    disabled={isUploadingPhoto}
                    aria-label={t('recipeForm.photoAdd')}
                    className="aspect-[4/3] rounded-2xl bg-surface-container-low border border-dashed border-outline-variant/20 flex flex-col items-center justify-center gap-1 text-on-surface-variant active:scale-[0.97] transition-transform disabled:opacity-50"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-2xl">add_a_photo</span>
                    <span className="text-[11px] font-semibold tabular-nums">{images.length + uploadingCount}/{MAX_RECIPE_IMAGES}</span>
                  </button>
                )}
              </div>
              {images.length > 0 && <p className="text-xs text-on-surface-variant px-1">{t('recipeForm.photoHint')}</p>}
            </>
          )}
          {photoError && <p role="alert" className="text-sm font-semibold text-error px-1">{photoError}</p>}
        </section>

        <div>
          <label htmlFor="recipe-name" className={LABEL_CLASS}>{t('recipeForm.name')}</label>
          <input
            autoComplete="off"
            id="recipe-name"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className={FIELD_CLASS}
            placeholder={t('recipeForm.namePlaceholder')}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="recipe-prep-time" className={LABEL_CLASS}>{t('recipeForm.prepTime')}</label>
            <UnitInput
              id="recipe-prep-time"
              unit="min"
              value={prepTime}
              max={RECIPE_LIMITS.prepMinutes}
              decimals={0}
              placeholder="0"
              onValueChange={setPrepTime}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="recipe-portions" className={LABEL_CLASS}>{t('recipeForm.portions')}</label>
            <UnitInput
              id="recipe-portions"
              unit={t('recipeForm.portionsUnit')}
              value={portions}
              max={AMOUNT_LIMITS.portion}
              placeholder="1"
              onValueChange={setPortions}
            />
          </div>
        </div>

        <OvenField
          enabled={ovenEnabled}
          onEnabledChange={setOvenEnabled}
          appliance={applianceInput}
          onApplianceChange={setApplianceInput}
          temperature={ovenTemperatureInput}
          minutes={ovenMinutesInput}
          onMinutesChange={setOvenMinutesInput}
          mode={ovenModeInput}
          onTemperatureChange={setOvenTemperatureInput}
          onModeChange={setOvenModeInput}
        />

        <section className="flex flex-col gap-2.5 mt-1">
          <h2 className={`${SECTION_LABEL_CLASS} px-1`}>{t('recipeForm.ingredients')}</h2>

          {ingredients.length === 0 && (
            <p className="text-sm text-on-surface-variant px-1">{t('recipeForm.noIngredients')}</p>
          )}

          {missingProducts && (
            <p role="alert" className="text-sm font-semibold text-error bg-error/10 rounded-2xl px-4 py-3">{t('recipeForm.productsMissing')}</p>
          )}

          <RecipeIngredientsEditor
            ingredients={ingredients}
            sections={sections}
            duplicateSectionIds={duplicateSections}
            addButtonClass={addFieldClass}
            footer={(
              <div className="flex items-center justify-between gap-3 h-[52px]">
                <span className="text-[13px] font-semibold text-on-surface-variant">{t('recipeForm.perPortion')}</span>
                <span className="flex items-center gap-2 min-w-0 text-xs font-semibold tabular-nums">
                  <span className="text-primary">{formatCompactNumber(perPortion.kcal)} kcal</span>
                  <span className={macroTextClass.protein}>{t('plan.summary.proteinShort')} {Math.round(perPortion.protein)}</span>
                  <span className={macroTextClass.fat}>{t('plan.summary.fatShort')} {Math.round(perPortion.fat)}</span>
                  <span className={macroTextClass.carbs}>{t('plan.summary.carbsShort')} {Math.round(perPortion.carbs)}</span>
                </span>
              </div>
            )}
            onMove={(activeKey, overId) => setIngredients(moveIngredient(ingredients, sections, activeKey, overId))}
            onEdit={index => {
              const product = ingredients[index]?.product;
              if (product) setAmountTarget({ product, index });
              else chooseProductFor(index);
            }}
            onRemove={setIngredientToDelete}
            onConfirmEstimate={confirmEstimate}
            onSwapVariant={swapVariant}
            onCorrectEstimate={index => {
              const product = ingredients[index]?.product;
              if (!product) return;
              setCorrectedIndex(index);
              setNewProduct({ name: product.name, prefill: estimatedProductPrefill(product) });
            }}
            onAdd={openAddIngredient}
            onSplit={() => applySections(splitIntoSections(ingredients, t('recipeForm.firstSection')))}
            onAddSection={() => setSections([...sections, newSection()])}
            onRenameSection={(sectionId, sectionName) => setSections(sections.map(section => (
              section.id === sectionId ? { ...section, name: sectionName } : section
            )))}
            onRemoveSection={handleRemoveSection}
          />
        </section>

        <section className="flex flex-col gap-2.5 mt-1">
          <h2 className={`${SECTION_LABEL_CLASS} px-1`}>{t('recipeForm.steps')}</h2>

          <RecipeStepsEditor steps={instructions} onChange={setInstructions} onRemove={setStepToDelete} />

          <button type="button" onClick={handleAddStep} className={addFieldClass}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
            {t('recipeForm.addStep')}
          </button>
        </section>

        <div>
          <label htmlFor="recipe-source" className={LABEL_CLASS}>{t('recipeForm.source')}</label>
          <input
            autoComplete="off"
            id="recipe-source"
            type="url"
            inputMode="url"
            value={sourceUrl}
            maxLength={RECIPE_SOURCE_MAX_LENGTH}
            onChange={e => setSourceUrl(e.target.value)}
            aria-invalid={sourceUrlInvalid}
            aria-describedby={sourceUrlInvalid ? 'recipe-source-error' : undefined}
            className={FIELD_CLASS}
            placeholder={t('recipeForm.sourcePlaceholder')}
          />
          {sourceUrlInvalid && (
            <p id="recipe-source-error" className="text-xs font-semibold text-error px-1 mt-1.5">{t('recipeForm.sourceInvalid')}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveRecipe}
          disabled={saveDisabled}
          className="mt-2 w-full h-[52px] rounded-full bg-primary text-on-primary font-bold text-[15px] active:scale-[0.98] transition-transform disabled:bg-surface-container-highest disabled:text-on-surface-variant/60 disabled:active:scale-100"
        >
          {isSaving ? t('recipeForm.saving') : t('recipeForm.saveRecipe')}
        </button>
      </main>

      {showIngredientSearch && (
        <IngredientSearch
          key={productTarget ?? 'new'}
          initialQuery={productTarget === null ? '' : ingredients[productTarget]?.search ?? ingredients[productTarget]?.name}
          prompt={productTarget === null ? undefined : t('recipeIngredients.chooseFor', { name: ingredients[productTarget]?.name ?? '' })}
          onClose={closeIngredientSearch}
          onSelect={openAmount}
          onAddProduct={productName => setNewProduct({ name: productName })}
          onScan={() => setShowScanner(true)}
        />
      )}

      {amountTarget && (
        <IngredientAmountScreen
          key={`${amountTarget.product.id}-${amountTarget.index}`}
          product={amountTarget.product}
          initial={amountTarget.index === null ? undefined : ingredients[amountTarget.index]}
          submitLabel={t(amountTarget.index === null ? 'recipeIngredients.add' : 'recipeIngredients.save')}
          onSubmit={handleAmountSubmit}
          onBack={() => setAmountTarget(null)}
        />
      )}

      {newProduct && (
        <NewProductSheet
          key={newProduct.barCode ?? newProduct.name ?? 'manual'}
          draft={newProduct}
          onClose={() => {
            setNewProduct(null);
            setCorrectedIndex(null);
          }}
          onCreated={product => (correctedIndex === null
            ? chooseCreatedOrExistingProduct(product)
            : handleCorrectedProduct(correctedIndex, product))}
          existingProductAction={{ onOpen: chooseCreatedOrExistingProduct }}
        />
      )}

      {showLeaveConfirm && (
        <ConfirmSheet
          question={t('recipe.leaveTitle')}
          title={name.trim() || t('recipe.leaveNewName')}
          description={t('recipe.leaveText')}
          confirmLabel={t('recipe.leaveDiscard')}
          cancelLabel={t('recipe.leaveStay')}
          onConfirm={() => navigate(-1)}
          onCancel={() => setShowLeaveConfirm(false)}
        />
      )}

      {stepToDelete !== null && (
        <ConfirmSheet
          question={t('recipeForm.removeStepTitle')}
          title={stepTitle(instructions[stepToDelete] ?? { name: null }, stepToDelete)}
          detail={instructions[stepToDelete]?.text.trim() || undefined}
          description={t('recipeForm.removeStepText')}
          confirmLabel={t('recipeForm.removeStepConfirm')}
          onConfirm={() => handleDeleteStepConfirm(stepToDelete)}
          onCancel={() => setStepToDelete(null)}
        />
      )}

      {ingredientToDelete !== null && (
        <ConfirmSheet
          question={t('recipeForm.removeIngredientTitle')}
          title={ingredients[ingredientToDelete]?.name ?? ''}
          description={t('recipeForm.removeIngredientText')}
          confirmLabel={t('recipeForm.removeIngredientConfirm')}
          onConfirm={() => {
            setIngredients(ingredients.filter((_, i) => i !== ingredientToDelete));
            setIngredientToDelete(null);
          }}
          onCancel={() => setIngredientToDelete(null)}
        />
      )}

      {sectionToDelete !== null && (
        <ConfirmSheet
          question={t('recipeForm.removeSectionTitle')}
          title={sections.find(section => section.id === sectionToDelete)?.name.trim()
            || t('recipeForm.sectionFallback', { number: sections.findIndex(section => section.id === sectionToDelete) + 1 })}
          description={t('recipeForm.removeSectionText', { count: ingredients.filter(ingredient => ingredient.sectionId === sectionToDelete).length })}
          confirmLabel={t('recipeForm.removeSectionConfirm')}
          onConfirm={() => {
            applySections(removeSection({ sections, ingredients }, sectionToDelete));
            setSectionToDelete(null);
          }}
          onCancel={() => setSectionToDelete(null)}
        />
      )}

      {viewedImage !== null && images.length > 0 && (
        <RecipePhotoViewer
          images={images}
          startIndex={viewedImage}
          alt={name.trim() || t('recipePhotoViewer.title')}
          onClose={() => setViewedImage(null)}
          editing={{
            canAdd: images.length + uploadingCount < MAX_RECIPE_IMAGES,
            uploading: isUploadingPhoto,
            error: photoError,
            covered: showPhotoSheet || editedImage !== null,
            onAdd: () => setShowPhotoSheet(true),
            onFrame: setEditedImage,
            onMakeMain: index => setImages(current => makeMainImage(current, index)),
            onRemove: removeImage,
          }}
        />
      )}

      {showPhotoSheet && (
        <RecipePhotoSheet onPick={handlePhotosPicked} onClose={() => setShowPhotoSheet(false)} />
      )}

      {editedImage !== null && images[editedImage] && (
        <RecipePhotoFocusSheet
          key={images[editedImage].url}
          image={images[editedImage]}
          isMain={editedImage === 0}
          onDone={image => {
            setImages(replaceImage(editedImage, image));
            setEditedImage(null);
          }}
          onMakeMain={image => {
            setImages(makeMainImage(replaceImage(editedImage, image), editedImage));
            setEditedImage(null);
          }}
          onRemove={() => removeImage(editedImage)}
          onClose={() => setEditedImage(null)}
        />
      )}

      {showScanner && <LazyBarcodeScanner onDetected={handleBarCode} onClose={() => setShowScanner(false)} />}
      {barcodeLookup.pending && <BarcodeLookupPending onCancel={barcodeLookup.cancel} />}
    </div>
  );
}

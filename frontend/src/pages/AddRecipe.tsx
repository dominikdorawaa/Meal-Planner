import { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAppData } from '../lib/AppDataContext';
import { api, ApiError, type Product } from '../lib/apiClient';
import { useBarcodeLookup } from '../lib/useBarcodeLookup';
import { missingProductMessage } from '../lib/barcodeLookup';
import {
  chosenProductName,
  defaultIngredientAmount,
  ingredientAmountLabel,
  ingredientMacros,
  ingredientsWithoutProduct,
  recipeMacrosPerPortion,
  otherVariants,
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
import { appliance, ovenMode, ovenPayload, ovenTemperature, type Appliance, type OvenMode } from '../lib/oven';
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
import { newStepDraft, stepTitle, stepsOfRecipe, stepsPayload, type RecipeStepDraft } from '../lib/recipeSteps';
import { resizeRecipePhoto } from '../lib/recipePhoto';
import { formatCompactNumber } from '../lib/compactNumber';
import { AMOUNT_LIMITS, RECIPE_LIMITS, isPositiveWithinLimit } from '../lib/inputLimits';
import { UnitInput } from '../components/FormFields';
import { FIELD_CLASS, LABEL_CLASS, SECTION_LABEL_CLASS } from '../lib/formStyles';
import { macroTextClass } from '../lib/macroColors';
import {
  estimatedProductPayload,
  estimatedProductPrefill,
  importedRecipeDraft,
  isImportedRecipe,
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
  ovenMode: OvenMode | null;
  appliance: Appliance | null;
  portions: string;
  images: RecipeImage[];
  ingredients: IngredientDraft[];
  instructions: RecipeStepDraft[];
}

function draftSnapshot(draft: RecipeDraft): string {
  return JSON.stringify([
    draft.name,
    draft.prepTime,
    draft.ovenTemperature,
    draft.ovenMode,
    usesOven(draft) ? draft.appliance ?? 'OVEN' : null,
    draft.portions,
    draft.images.map(({ url, focus_x, focus_y }) => [url, focus_x, focus_y]),
    draft.ingredients.map(({ name, amount, unit, product }) => [name, amount, unit, product?.id ?? null]),
    draft.instructions.map(step => [step.name, step.text]),
  ]);
}

function usesOven(draft: RecipeDraft): boolean {
  return draft.ovenTemperature !== '' || draft.ovenMode !== null || draft.appliance === 'AIR_FRYER';
}

const EMPTY_DRAFT: RecipeDraft = { name: '', prepTime: '', ovenTemperature: '', ovenMode: null, appliance: null, portions: '', images: [], ingredients: [], instructions: [] };

export default function AddRecipe() {
  const { id } = useParams();
  const isEditMode = !!id;
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refreshRecipes } = useAppData();
  const [imported] = useState<RecipeDraft | null>(() => {
    const importedRecipe = (location.state as { importedRecipe?: unknown } | null)?.importedRecipe;
    return !isEditMode && isImportedRecipe(importedRecipe) ? importedRecipeDraft(importedRecipe) : null;
  });
  const initial = imported ?? EMPTY_DRAFT;

  const [name, setName] = useState(initial.name);
  const [prepTime, setPrepTime] = useState(initial.prepTime);
  const [ovenTemperatureInput, setOvenTemperatureInput] = useState(initial.ovenTemperature);
  const [ovenModeInput, setOvenModeInput] = useState<OvenMode | null>(initial.ovenMode);
  const [applianceInput, setApplianceInput] = useState<Appliance>(initial.appliance ?? 'OVEN');
  const [ovenEnabled, setOvenEnabled] = useState(usesOven(initial));
  const ovenTemperatureValue = ovenEnabled ? ovenTemperatureInput : '';
  const applianceValue = ovenEnabled ? applianceInput : null;
  const ovenModeValue = applianceValue === 'OVEN' ? ovenModeInput : null;
  const [portions, setPortions] = useState(initial.portions);
  const [images, setImages] = useState<RecipeImage[]>(initial.images);

  const [baseMacros, setBaseMacros] = useState({ kcal: 0, p: 0, f: 0, c: 0 });

  const [ingredients, setIngredients] = useState<IngredientDraft[]>(initial.ingredients);
  const [instructions, setInstructions] = useState<RecipeStepDraft[]>(initial.instructions);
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
    && draftSnapshot({ name, prepTime, ovenTemperature: ovenTemperatureValue, ovenMode: ovenModeValue, appliance: applianceValue, portions, images, ingredients, instructions }) !== savedSnapshot;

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

        const loaded: RecipeDraft = {
          name: recipe.name,
          prepTime: recipe.prep_time ? recipe.prep_time.toString() : '',
          ovenTemperature: ovenTemperature(recipe.oven_temperature)?.toString() ?? '',
          ovenMode: ovenMode(recipe.oven_mode),
          appliance: appliance(recipe.appliance),
          portions: recipe.portions ? recipe.portions.toString() : '1',
          images: recipeImages(recipe),
          instructions: stepsOfRecipe(recipe).map(step => newStepDraft(step)),
          ingredients: (recipe.ingredients ?? []).map((ingredient: IngredientDraft) => ({
            id: ingredient.id,
            name: ingredient.name,
            amount: Number(ingredient.amount),
            unit: ingredient.unit,
            product: ingredient.product ?? null,
          })),
        };
        setName(loaded.name);
        setPrepTime(loaded.prepTime);
        setOvenTemperatureInput(loaded.ovenTemperature);
        setOvenModeInput(loaded.ovenMode);
        setApplianceInput(loaded.appliance ?? 'OVEN');
        setOvenEnabled(usesOven(loaded));
        setPortions(loaded.portions);
        setImages(loaded.images);
        setInstructions(loaded.instructions);
        setIngredients(loaded.ingredients);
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
      ? { ...ingredient, ...swappedQuantity(ingredient, variant), product: variant.product, estimated: false }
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
      setIngredients(previous => [...previous, { product, name: product.name, amount, unit }]);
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

  const handleSaveRecipe = async () => {
    if (!user || !name.trim() || isUploadingPhoto || missingProducts) return;
    setIsSaving(true);
    setSaveError(null);

    const created = new Map<Product, Product>();
    const ready = [...ingredients];
    try {
      for (let i = 0; i < ready.length; i++) {
        const product = ready[i].product;
        if (needsCreating(product)) {
          const saved = created.get(product) ?? await api.products.create(estimatedProductPayload(product));
          created.set(product, saved);
          ready[i] = { ...ready[i], product: saved, estimated: false };
        }
      }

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
        ...ovenPayload(ovenTemperatureValue, ovenModeValue, applianceValue),
        portions: portionCount,
        ...stepsPayload(instructions),
        ingredients: ready.map(ing => ({
          name: ing.name,
          amount: ing.amount,
          unit: ing.unit,
          product: { id: ing.product?.id }
        }))
      };

      if (isEditMode && id) {
        await api.recipes.update(id, recipePayload);
      } else {
        await api.recipes.create(recipePayload);
      }

      await refreshRecipes();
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
  const saveDisabled = !name.trim() || !hasUnsavedChanges || isSaving || isUploadingPhoto || missingProducts || portionsInvalid;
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
          <p role="status" className="text-sm font-semibold text-on-surface bg-surface-container-low rounded-2xl px-4 py-3">{t('recipeForm.importedHint')}</p>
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

          {ingredients.length > 0 && (
            <div className="bg-surface-container-low rounded-[22px] px-4">
              <ul>
                {ingredients.map((ing, idx) => {
                  const kcal = ingredientMacros(ing).kcal;
                  const product = ing.product;
                  const productName = chosenProductName(ing);
                  const variants = otherVariants(ing);
                  return (
                    <li key={ing.id ?? idx} className="border-t border-outline-variant/10 first:border-t-0">
                      <div className="flex items-center gap-1 min-h-[56px]">
                      <button
                        type="button"
                        onClick={() => (product ? setAmountTarget({ product, index: idx }) : chooseProductFor(idx))}
                        aria-label={t(product ? 'recipeIngredients.edit' : 'recipeForm.chooseProduct', { name: ing.name })}
                        className="flex flex-1 min-w-0 items-center gap-3 py-2 text-left"
                      >
                        <span className="flex flex-col flex-1 min-w-0">
                          <span className="text-[15px] font-medium text-on-surface truncate">{ing.name}</span>
                          {!product && (
                            <span className="flex items-center gap-1 text-xs font-semibold text-error mt-0.5">
                              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">error</span>
                              <span className="truncate">{t('recipeForm.chooseProduct', { name: ing.name })}</span>
                            </span>
                          )}
                          {product && (productName || kcal > 0) && (
                            <span className="flex items-center gap-1.5 min-w-0 text-xs text-on-surface-variant mt-0.5">
                              {productName && <span className="truncate">{productName}</span>}
                              {productName && kcal > 0 && <span aria-hidden="true" className="shrink-0 text-on-surface-variant/60">·</span>}
                              {kcal > 0 && <span className="shrink-0 tabular-nums">{formatCompactNumber(kcal)} kcal</span>}
                            </span>
                          )}
                        </span>
                        <span className="text-sm font-semibold text-on-surface-variant tabular-nums shrink-0">
                          {ingredientAmountLabel(ing)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIngredientToDelete(idx)}
                        aria-label={t('recipeForm.removeIngredient', { name: ing.name })}
                        className="w-10 h-10 -mr-2.5 rounded-full flex items-center justify-center text-on-surface-variant/70 hover:bg-surface-container-high hover:text-on-surface transition-colors shrink-0"
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                      </div>
                      {!ing.estimated && variants.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pb-3 -mt-1">
                          <span className="flex items-center gap-1 mr-0.5 text-xs font-semibold text-on-surface-variant">
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">swap_horiz</span>
                            {t('recipeForm.swapVariant')}
                          </span>
                          {variants.map(variant => (
                            <button
                              key={variant.product.id ?? variant.label}
                              type="button"
                              onClick={() => swapVariant(idx, variant)}
                              aria-label={t('recipeForm.swapVariantFor', { name: ing.name, variant: variant.label })}
                              className="h-9 max-w-[11rem] px-4 rounded-full bg-surface-container-high text-on-surface text-xs font-bold truncate active:scale-95 transition-transform"
                            >
                              {variant.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {ing.estimated && product && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 -mt-1">
                          <span className="flex flex-1 min-w-[160px] items-center gap-1 text-xs font-semibold text-on-surface-variant">
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-macro-fat">auto_awesome</span>
                            {t('recipeForm.estimatedProduct')}
                          </span>
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => confirmEstimate(idx)}
                              aria-label={t('recipeForm.estimateConfirmFor', { name: ing.name })}
                              className="h-9 px-4 rounded-full bg-primary text-on-primary text-xs font-bold active:scale-95 transition-transform"
                            >
                              {t('recipeForm.estimateConfirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectedIndex(idx);
                                setNewProduct({ name: product.name, prefill: estimatedProductPrefill(product) });
                              }}
                              aria-label={t('recipeForm.estimateCorrectFor', { name: ing.name })}
                              className="h-9 px-4 rounded-full bg-surface-container-high text-on-surface text-xs font-bold active:scale-95 transition-transform"
                            >
                              {t('recipeForm.estimateCorrect')}
                            </button>
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center justify-between gap-3 h-[52px] border-t border-outline-variant/10">
                <span className="text-[13px] font-semibold text-on-surface-variant">{t('recipeForm.perPortion')}</span>
                <span className="flex items-center gap-2 min-w-0 text-xs font-semibold tabular-nums">
                  <span className="text-primary">{formatCompactNumber(perPortion.kcal)} kcal</span>
                  <span className={macroTextClass.protein}>{t('plan.summary.proteinShort')} {Math.round(perPortion.protein)}</span>
                  <span className={macroTextClass.fat}>{t('plan.summary.fatShort')} {Math.round(perPortion.fat)}</span>
                  <span className={macroTextClass.carbs}>{t('plan.summary.carbsShort')} {Math.round(perPortion.carbs)}</span>
                </span>
              </div>
            </div>
          )}

          <button type="button" onClick={() => setShowIngredientSearch(true)} className={addFieldClass}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
            {t('recipeForm.addIngredient')}
          </button>
        </section>

        <section className="flex flex-col gap-2.5 mt-1">
          <h2 className={`${SECTION_LABEL_CLASS} px-1`}>{t('recipeForm.steps')}</h2>

          <RecipeStepsEditor steps={instructions} onChange={setInstructions} onRemove={setStepToDelete} />

          <button type="button" onClick={handleAddStep} className={addFieldClass}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
            {t('recipeForm.addStep')}
          </button>
        </section>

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

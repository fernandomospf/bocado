import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { FoodSource, Prisma, Recipe, RecipeIngredient } from '@prisma/client';
import { NORMALIZED_NAME_SQL, normalizeName } from '../foods/food-normalize';
import { PrismaService } from '../prisma/prisma.service';
import { SaveRecipeDto } from './dto/recipe.dto';
import { computeRecipe } from './recipe.math';
import { buildShoppingList, type ShoppingRecipe } from './shopping-list';

type RecipeWithIngredients = Recipe & { ingredients: RecipeIngredient[] };

/** Formato usado pela busca de alimentos (origin 'recipe'). */
export interface RecipeFoodResult {
  id: string;
  name: string;
  origin: 'recipe';
  per100: { kcal: number; protein: number; carbs: number; fat: number };
  portion?: { grams: number; label: string };
  whole: { grams: number };
}

const SEARCH_SCAN_LIMIT = 300;

@Injectable()
export class RecipesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Quem pode VER uma receita: o dono e, se ela estiver compartilhada, os membros da casa.
   * Ponto único da regra de acesso (a parte da casa é preenchida quando o usuário tiver uma).
   */
  protected async visibleWhere(userId: string): Promise<Prisma.RecipeWhereInput> {
    const householdId = await this.householdOf(userId);
    return householdId ? { OR: [{ ownerId: userId }, { householdId }] } : { ownerId: userId };
  }

  /** Casa do usuário (uma só por pessoa), se tiver. */
  protected async householdOf(userId: string): Promise<string | null> {
    const member = await this.prisma.householdMember.findUnique({ where: { userId }, select: { householdId: true } });
    return member?.householdId ?? null;
  }

  /** Compartilha a receita com a casa (ou volta a privada). Só o dono, e só quem tem casa. */
  async setShared(userId: string, id: string, shared: boolean) {
    await this.assertOwner(userId, id);
    let householdId: string | null = null;
    if (shared) {
      householdId = await this.householdOf(userId);
      if (!householdId) throw new BadRequestException('Você não está em uma casa');
    }
    const recipe = await this.prisma.recipe.update({
      where: { id },
      data: { householdId },
      include: { ingredients: { orderBy: { position: 'asc' } } },
    });
    return this.serialize(recipe, userId);
  }

  /** Receitas visíveis, as mais usadas primeiro (empate: a editada mais recentemente). */
  async list(userId: string) {
    const recipes = await this.prisma.recipe.findMany({
      where: await this.visibleWhere(userId),
      include: { ingredients: { select: { grams: true } }, owner: { select: { name: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    const usage = await this.usageById(userId, recipes);

    return recipes
      .map((r) => {
        const baseGrams = baseGramsOf(r, r.ingredients);
        return {
          id: r.id,
          name: r.name,
          servings: r.servings,
          baseGrams,
          per100: per100Of(r),
          portionGrams: r.servings ? round1(baseGrams / r.servings) : null,
          ingredientCount: r.ingredients.length,
          isOwner: r.ownerId === userId,
          shared: r.householdId !== null,
          // Só o nome de quem criou, e só em receita da casa de outra pessoa
          ownerName: r.householdId !== null && r.ownerId !== userId ? r.owner.name : null,
          timesUsed: usage.get(r.id) ?? 0,
          updatedAt: r.updatedAt,
        };
      })
      .sort((a, b) => b.timesUsed - a.timesUsed || b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  /**
   * Quantas vezes o usuário registrou cada receita, só nas refeições dele (nunca de outra pessoa).
   * Conta os itens com recipeId e, apenas quando recipeId é nulo (itens antigos), pelo nome normalizado.
   */
  private async usageById(userId: string, recipes: { id: string; name: string }[]): Promise<Map<string, number>> {
    if (recipes.length === 0) return new Map();
    const rname = Prisma.raw(NORMALIZED_NAME_SQL('r.name'));
    const iname = Prisma.raw(NORMALIZED_NAME_SQL('i.name'));
    const ids = recipes.map((r) => r.id);
    const rows = await this.prisma.$queryRaw<{ id: string; times: bigint }[]>`
      SELECT r.id::text AS id, COUNT(i.id) AS times
        FROM recipes r
        JOIN meal_items i
          ON i."recipeId" = r.id OR (i."recipeId" IS NULL AND ${iname} = ${rname})
        JOIN meals m ON m.id = i."mealId"
       WHERE m."userId" = ${userId}::uuid
         AND r.id = ANY(${ids}::uuid[])
       GROUP BY r.id`;
    return new Map(rows.map((r) => [r.id, Number(r.times)]));
  }

  /** Só receitas visíveis à pessoa (dela ou da casa dela); qualquer outra é "não encontrada", sem diferenciar. */
  async shoppingList(userId: string, items: { recipeId: string; times: number }[]) {
    // A mesma receita repetida soma as vezes (até 10 no total)
    const times = new Map<string, number>();
    for (const i of items) times.set(i.recipeId, Math.min(10, (times.get(i.recipeId) ?? 0) + i.times));
    const ids = [...times.keys()];

    const recipes = await this.prisma.recipe.findMany({
      where: { AND: [{ id: { in: ids } }, await this.visibleWhere(userId)] },
      include: { ingredients: { orderBy: { position: 'asc' }, include: { food: { select: { category: true, source: true } } } } },
    });
    if (recipes.length !== ids.length) throw new NotFoundException('Receita não encontrada');

    const groups = buildShoppingList(
      recipes.map((r) => ({
        times: times.get(r.id) ?? 1,
        ingredients: r.ingredients.map((i) => ({
          name: i.name,
          grams: i.grams,
          // Só a categoria da TACO agrupa; produtos e alimentos próprios caem em "Outros"
          category: i.food?.source === FoodSource.TACO ? i.food.category : null,
        })),
      })),
    );
    return {
      recipes: recipes.map((r) => ({ id: r.id, name: r.name, times: times.get(r.id) ?? 1 })),
      groups,
      itemCount: groups.reduce((s, g) => s + g.items.length, 0),
    };
  }

  /** Receita visível à pessoa, com os ingredientes (usada pelo planejamento em lote). Nula se não for dela nem da casa. */
  async visibleRecipe(userId: string, id: string) {
    const recipe = await this.prisma.recipe.findFirst({
      where: { AND: [{ id }, await this.visibleWhere(userId)] },
      include: { ingredients: { orderBy: { position: 'asc' } } },
    });
    return recipe ? { ...recipe, baseGrams: baseGramsOf(recipe, recipe.ingredients) } : null;
  }

  /**
   * Itens do planejamento viram entrada da lista de compras (mesma soma e mesmo arredondamento da lista de receitas):
   * item de receita visível = ingredientes na proporção da porção (gramas do item / peso base da receita);
   * qualquer outro item = ele mesmo, pelos gramas (a categoria vem da TACO quando há foodId).
   */
  async expandForShopping(
    userId: string,
    lines: { recipeId?: string | null; foodId?: string | null; name: string; grams: number }[],
  ): Promise<ShoppingRecipe[]> {
    const recipeIds = [...new Set(lines.map((l) => l.recipeId).filter((v): v is string => !!v))];
    const recipes = recipeIds.length
      ? await this.prisma.recipe.findMany({
          where: { AND: [{ id: { in: recipeIds } }, await this.visibleWhere(userId)] },
          include: { ingredients: { orderBy: { position: 'asc' }, include: { food: { select: { category: true, source: true } } } } },
        })
      : [];
    const byId = new Map(recipes.map((r) => [r.id, r]));
    const foodIds = [...new Set(lines.filter((l) => !(l.recipeId && byId.has(l.recipeId))).map((l) => l.foodId).filter((v): v is string => !!v))];
    const foods = foodIds.length
      ? await this.prisma.food.findMany({ where: { id: { in: foodIds }, source: FoodSource.TACO }, select: { id: true, category: true } })
      : [];
    const category = new Map(foods.map((f) => [f.id, f.category]));

    return lines.map((l) => {
      const r = l.recipeId ? byId.get(l.recipeId) : undefined;
      if (!r) return { times: 1, ingredients: [{ name: l.name, grams: l.grams, category: (l.foodId && category.get(l.foodId)) || null }] };
      const base = baseGramsOf(r, r.ingredients);
      return {
        times: base > 0 ? l.grams / base : 0,
        ingredients: r.ingredients.map((i) => ({
          name: i.name,
          grams: i.grams,
          category: i.food?.source === FoodSource.TACO ? i.food.category : null,
        })),
      };
    });
  }

  async get(userId: string, id: string) {
    const recipe = await this.prisma.recipe.findFirst({
      where: { AND: [{ id }, await this.visibleWhere(userId)] },
      include: { ingredients: { orderBy: { position: 'asc' } } },
    });
    if (!recipe) throw new NotFoundException('Receita não encontrada');
    return this.serialize(recipe, userId);
  }

  async create(userId: string, dto: SaveRecipeDto) {
    const data = await this.prepare(userId, dto);
    const recipe = await this.prisma.recipe.create({
      data: { ...data.fields, ownerId: userId, ingredients: { create: data.ingredients } },
      include: { ingredients: { orderBy: { position: 'asc' } } },
    });
    return this.serialize(recipe, userId);
  }

  async update(userId: string, id: string, dto: SaveRecipeDto) {
    await this.assertOwner(userId, id);
    const data = await this.prepare(userId, dto);
    const recipe = await this.prisma.$transaction(async (tx) => {
      await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
      return tx.recipe.update({
        where: { id },
        data: { ...data.fields, ingredients: { create: data.ingredients } },
        include: { ingredients: { orderBy: { position: 'asc' } } },
      });
    });
    return this.serialize(recipe, userId);
  }

  /** Cópia própria (privada) de uma receita visível, ex.: a de outro membro da casa. */
  async duplicate(userId: string, id: string) {
    const src = await this.prisma.recipe.findFirst({
      where: { AND: [{ id }, await this.visibleWhere(userId)] },
      include: { ingredients: { orderBy: { position: 'asc' } } },
    });
    if (!src) throw new NotFoundException('Receita não encontrada');
    const recipe = await this.prisma.recipe.create({
      data: {
        ownerId: userId,
        name: `${src.name} (cópia)`.slice(0, 120),
        notes: src.notes,
        totalCookedGrams: src.totalCookedGrams,
        servings: src.servings,
        kcal100: src.kcal100,
        protein100: src.protein100,
        carbs100: src.carbs100,
        fat100: src.fat100,
        ingredients: {
          create: src.ingredients.map((i) => ({
            // foodId só se for da base pública ou do próprio usuário; o resto vira snapshot
            foodId: null,
            name: i.name,
            grams: i.grams,
            kcal: i.kcal,
            protein: i.protein,
            carbs: i.carbs,
            fat: i.fat,
            position: i.position,
          })),
        },
      },
      include: { ingredients: { orderBy: { position: 'asc' } } },
    });
    return this.serialize(recipe, userId);
  }

  async remove(userId: string, id: string) {
    await this.assertOwner(userId, id);
    await this.prisma.recipe.delete({ where: { id } });
  }

  /** Receitas visíveis que casam com a busca, no formato da busca de alimentos. */
  async searchAsFoods(userId: string, tokens: string[], limit: number): Promise<RecipeFoodResult[]> {
    const recipes = await this.prisma.recipe.findMany({
      where: await this.visibleWhere(userId),
      include: { ingredients: { select: { grams: true } } },
      orderBy: { updatedAt: 'desc' },
      take: SEARCH_SCAN_LIMIT,
    });
    return recipes
      .filter((r) => {
        const name = normalizeName(r.name);
        return tokens.every((t) => name.includes(t));
      })
      .slice(0, limit)
      .map((r) => {
        const baseGrams = baseGramsOf(r, r.ingredients);
        return {
          id: r.id,
          name: r.name,
          origin: 'recipe' as const,
          per100: per100Of(r),
          ...(r.servings ? { portion: { grams: round1(baseGrams / r.servings), label: '1 porção' } } : {}),
          whole: { grams: baseGrams },
        };
      });
  }

  /**
   * Só o dono edita ou exclui. Quem não vê a receita recebe 404 (não revela que ela existe);
   * quem vê, mas não é dono (membro da casa), recebe 403.
   */
  private async assertOwner(userId: string, id: string) {
    const recipe = await this.prisma.recipe.findFirst({
      where: { AND: [{ id }, await this.visibleWhere(userId)] },
      select: { ownerId: true },
    });
    if (!recipe) throw new NotFoundException('Receita não encontrada');
    if (recipe.ownerId !== userId) throw new ForbiddenException('Só quem criou a receita pode alterá-la');
  }

  /** Recalcula os valores por 100 g e valida os alimentos de origem (base pública ou próprios do usuário). */
  private async prepare(userId: string, dto: SaveRecipeDto) {
    const nutrition = computeRecipe(dto.ingredients, dto.totalCookedGrams, dto.servings);

    const foodIds = [...new Set(dto.ingredients.map((i) => i.foodId).filter((v): v is string => !!v))];
    const allowed = foodIds.length
      ? await this.prisma.food.findMany({
          where: {
            id: { in: foodIds },
            // Base pública (TACO e produtos do acervo) ou alimento próprio do usuário
            OR: [{ source: { in: [FoodSource.TACO, FoodSource.OFF, FoodSource.LABEL] } }, { userId }],
          },
          select: { id: true },
        })
      : [];
    const allowedIds = new Set(allowed.map((f) => f.id));

    return {
      fields: {
        name: dto.name,
        notes: dto.notes || null,
        totalCookedGrams: dto.totalCookedGrams ?? null,
        servings: dto.servings ?? null,
        kcal100: nutrition.per100.kcal,
        protein100: nutrition.per100.protein,
        carbs100: nutrition.per100.carbs,
        fat100: nutrition.per100.fat,
      },
      ingredients: dto.ingredients.map((i, position) => ({
        // Alimento inexistente ou de outro usuário: guarda só o snapshot dos valores
        foodId: i.foodId && allowedIds.has(i.foodId) ? i.foodId : null,
        name: i.name,
        grams: i.grams,
        kcal: i.kcal,
        protein: i.protein,
        carbs: i.carbs,
        fat: i.fat,
        position,
      })),
    };
  }

  private serialize(r: RecipeWithIngredients, userId: string) {
    const nutrition = computeRecipe(r.ingredients, r.totalCookedGrams, r.servings);
    return {
      id: r.id,
      name: r.name,
      notes: r.notes,
      totalCookedGrams: r.totalCookedGrams,
      servings: r.servings,
      isOwner: r.ownerId === userId,
      shared: r.householdId !== null,
      nutrition,
      ingredients: r.ingredients.map((i) => ({
        id: i.id,
        foodId: i.foodId,
        name: i.name,
        grams: i.grams,
        kcal: i.kcal,
        protein: i.protein,
        carbs: i.carbs,
        fat: i.fat,
      })),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function baseGramsOf(r: Pick<Recipe, 'totalCookedGrams'>, ingredients: { grams: number }[]) {
  return round1(r.totalCookedGrams ?? ingredients.reduce((s, i) => s + i.grams, 0));
}

function per100Of(r: Pick<Recipe, 'kcal100' | 'protein100' | 'carbs100' | 'fat100'>) {
  return { kcal: r.kcal100, protein: r.protein100, carbs: r.carbs100, fat: r.fat100 };
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Transaction } from './entities/transaction.entity';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { SuggestedCategoryDto } from './dto/suggested-category.dto';
import { CategoriesService } from '../categories/categories.service';

/**
 * Minimum trigram similarity (0-1) a historical transaction's description must
 * reach against the target transaction before it is considered as a candidate
 * for a category suggestion. Tuned empirically; raise to reduce false
 * positives, lower to surface suggestions with less categorized history.
 */
const SUGGESTION_SIMILARITY_THRESHOLD = 0.25;

/** How many of the most similar historical transactions to consider per suggestion. */
const SUGGESTION_CANDIDATE_LIMIT = 5;

/**
 * Strips the parts of a transaction description that tend to vary between
 * otherwise-identical recurring transactions (dates, reference/order numbers,
 * card suffixes, ...) so that trigram similarity focuses on the stable
 * merchant/payee portion of the text.
 */
function normalizeDescription(description: string): string {
  return description
    .toLowerCase()
    .replace(/\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthBounds(month: string): { start: Date; end: Date } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionsRepository: Repository<Transaction>,
    private readonly categoriesService: CategoriesService,
  ) {}

  async create(createTransactionDto: CreateTransactionDto) {
    const { categoryId, ...rest } = createTransactionDto;
    const category = categoryId
      ? await this.categoriesService.findOne(categoryId)
      : null;
    const transaction = this.transactionsRepository.create({
      ...rest,
      category,
    });
    return this.transactionsRepository.save(transaction);
  }

  findAll(month?: string) {
    const { start, end } = monthBounds(month ?? currentMonth());
    return this.transactionsRepository.find({
      where: { date: Between(start, end) },
      relations: { category: true },
      order: { date: 'DESC' },
    });
  }

  async findAvailableMonths(): Promise<string[]> {
    const rows = await this.transactionsRepository
      .createQueryBuilder('transaction')
      .select("to_char(transaction.date, 'YYYY-MM')", 'month')
      .distinct(true)
      .orderBy('month', 'DESC')
      .getRawMany<{ month: string }>();

    const months = new Set(rows.map((row) => row.month));
    months.add(currentMonth());
    return Array.from(months).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  }

  async findAvailableYears(): Promise<string[]> {
    const rows = await this.transactionsRepository
      .createQueryBuilder('transaction')
      .select("to_char(transaction.date, 'YYYY')", 'year')
      .distinct(true)
      .orderBy('year', 'DESC')
      .getRawMany<{ year: string }>();

    const years = new Set(rows.map((row) => row.year));
    years.add(String(new Date().getFullYear()));
    return Array.from(years).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  }

  async findOne(id: number) {
    const transaction = await this.transactionsRepository.findOne({
      where: { id },
      relations: { category: true },
    });
    if (!transaction) {
      throw new NotFoundException(`Transaction #${id} not found`);
    }
    return transaction;
  }

  async update(id: number, updateTransactionDto: UpdateTransactionDto) {
    const transaction = await this.findOne(id);
    const { categoryId, ...rest } = updateTransactionDto;
    Object.assign(transaction, rest);
    if (categoryId !== undefined) {
      transaction.category = await this.categoriesService.findOne(categoryId);
    }
    return this.transactionsRepository.save(transaction);
  }

  async remove(id: number) {
    const transaction = await this.findOne(id);
    await this.transactionsRepository.remove(transaction);
    return transaction;
  }

  async existsByComposite(
    date: Date,
    description: string,
    amount: number,
  ): Promise<boolean> {
    const existing = await this.transactionsRepository.findOne({
      where: {
        date,
        description,
        amount,
      },
    });
    return existing !== null;
  }

  async suggestCategory(id: number): Promise<SuggestedCategoryDto | null> {
    const transaction = await this.findOne(id);
    const normalized = normalizeDescription(transaction.description);
    if (!normalized) {
      return null;
    }

    const candidates = await this.transactionsRepository
      .createQueryBuilder('transaction')
      .select('transaction.categoryId', 'categoryId')
      .addSelect(
        `similarity(regexp_replace(lower(transaction.description), '[0-9]+', '', 'g'), :normalized)`,
        'similarity',
      )
      .where('transaction.categoryId IS NOT NULL')
      .andWhere('transaction.id != :id', { id })
      .andWhere('transaction.deletedAt IS NULL')
      .setParameter('normalized', normalized)
      .orderBy('similarity', 'DESC')
      .limit(SUGGESTION_CANDIDATE_LIMIT)
      .getRawMany<{ categoryId: number; similarity: number }>();

    const relevant = candidates.filter(
      (candidate) => candidate.similarity >= SUGGESTION_SIMILARITY_THRESHOLD,
    );
    if (relevant.length === 0) {
      return null;
    }

    const scoreByCategory = new Map<number, number>();
    for (const candidate of relevant) {
      scoreByCategory.set(
        candidate.categoryId,
        (scoreByCategory.get(candidate.categoryId) ?? 0) + candidate.similarity,
      );
    }

    let bestCategoryId = relevant[0].categoryId;
    let bestScore = -Infinity;
    for (const [categoryId, score] of scoreByCategory) {
      if (score > bestScore) {
        bestScore = score;
        bestCategoryId = categoryId;
      }
    }

    const bestMatch = relevant.find(
      (candidate) => candidate.categoryId === bestCategoryId,
    );
    const category = await this.categoriesService.findOne(bestCategoryId);

    return {
      categoryId: category.id,
      categoryName: category.name,
      confidence: bestMatch?.similarity ?? 0,
    };
  }

  async createMany(
    createTransactionDtos: CreateTransactionDto[],
  ): Promise<Transaction[]> {
    const transactions = this.transactionsRepository.create(
      createTransactionDtos.map((dto) => ({ ...dto, category: null })),
    );
    return this.transactionsRepository.save(transactions);
  }
}

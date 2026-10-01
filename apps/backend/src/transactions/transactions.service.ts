import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Transaction } from './entities/transaction.entity';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { CategoriesService } from '../categories/categories.service';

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

  async createMany(
    createTransactionDtos: CreateTransactionDto[],
  ): Promise<Transaction[]> {
    const transactions = this.transactionsRepository.create(
      createTransactionDtos.map((dto) => ({ ...dto, category: null })),
    );
    return this.transactionsRepository.save(transactions);
  }
}

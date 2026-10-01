import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';
import { Transaction } from './entities/transaction.entity';
import { CategoriesModule } from '../categories/categories.module';
import { CategorySuggestionSchemaInitializer } from './category-suggestion-schema.initializer';

@Module({
  imports: [TypeOrmModule.forFeature([Transaction]), CategoriesModule],
  controllers: [TransactionsController],
  providers: [TransactionsService, CategorySuggestionSchemaInitializer],
  exports: [TransactionsService],
})
export class TransactionsModule { }

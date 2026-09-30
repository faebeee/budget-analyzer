import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../database/entities/base-entity';

export enum CategoryType {
  EXPENSE = 'expense',
  INCOME = 'income',
}

@Entity()
export class Category extends BaseEntity {
  @Column({ type: 'varchar' })
  @ApiProperty()
  name: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  @ApiProperty()
  monthlyLimit: number;

  @Column({ type: 'enum', enum: CategoryType })
  @ApiProperty({ enum: CategoryType })
  type: CategoryType;
}

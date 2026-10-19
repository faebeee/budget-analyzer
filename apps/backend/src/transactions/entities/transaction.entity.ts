import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../database/entities/base-entity';
import { Category } from '../../categories/entities/category.entity';

@Entity()
export class Transaction extends BaseEntity {
  @Column({ type: 'timestamp' })
  @ApiProperty()
  date: Date;

  @ManyToOne(() => Category, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn()
  @ApiProperty({ type: () => Category, nullable: true })
  category: Category | null;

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
  amount: number;

  @Column({ type: 'varchar' })
  @ApiProperty()
  description: string;

  @Column({ type: 'boolean', default: false })
  @ApiProperty()
  isYearly: boolean;
}

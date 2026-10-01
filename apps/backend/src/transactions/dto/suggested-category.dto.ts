import { ApiProperty } from '@nestjs/swagger';

export class SuggestedCategoryDto {
  @ApiProperty()
  categoryId: number;

  @ApiProperty()
  categoryName: string;

  @ApiProperty({ description: 'Similarity score in the [0, 1] range used to derive this suggestion' })
  confidence: number;
}

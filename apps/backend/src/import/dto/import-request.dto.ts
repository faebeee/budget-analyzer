import { ApiProperty } from '@nestjs/swagger';
import { Transform, plainToInstance } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { ImportConfigDto } from './import-config.dto';

export class ImportRequestDto {
  @ApiProperty({
    type: 'string',
    description:
      'JSON-encoded ImportConfigDto describing how to map the CSV columns to transaction fields.',
  })
  @Transform(({ value }) => {
    const raw = typeof value === 'string' ? safeJsonParse(value) : value;
    return plainToInstance(ImportConfigDto, raw);
  })
  @ValidateNested()
  config: ImportConfigDto;
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

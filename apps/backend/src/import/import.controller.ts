import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { ImportRequestDto } from './dto/import-request.dto';
import { ImportResultDto } from './dto/import-result.dto';
import { PersistResultDto } from './dto/persist-result.dto';
import { ImportService } from './import.service';

@Controller('import')
export class ImportController {
  constructor(private readonly importService: ImportService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        config: {
          type: 'string',
          description: 'JSON-encoded ImportConfigDto',
        },
      },
      required: ['file', 'config'],
    },
  })
  import(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: ImportRequestDto,
  ): ImportResultDto {
    if (!file) {
      throw new BadRequestException('A CSV file must be provided under the "file" field.');
    }

    return this.importService.parseCsv(file.buffer, body.config);
  }

  @Post('persist')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        config: {
          type: 'string',
          description: 'JSON-encoded ImportConfigDto',
        },
      },
      required: ['file', 'config'],
    },
  })
  async persist(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: ImportRequestDto,
  ): Promise<PersistResultDto> {
    if (!file) {
      throw new BadRequestException('A CSV file must be provided under the "file" field.');
    }

    return this.importService.persistTransactions(file.buffer, body.config);
  }
}

import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import type { ExportDto } from '@whatif/contracts';
import { createExportSchema, type CreateExportInput } from '@whatif/validation';
import type { Response } from 'express';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ExportsService } from './exports.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });

@Controller()
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Post('decisions/:id/exports')
  create(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createExportSchema)) b: CreateExportInput,
  ): Promise<ExportDto> {
    return this.exports.create(a.userId, id, b.kind);
  }

  @Get('exports/:exportId')
  async download(
    @Auth() a: AuthContext,
    @Param('exportId', uuid()) exportId: string,
    @Res() res: Response,
  ): Promise<void> {
    const f = await this.exports.download(a.userId, exportId);
    res
      .status(200)
      .set({
        'content-type': f.contentType,
        'content-disposition': `attachment; filename="${f.filename.replace(/[^\w.-]/g, '_')}"`,
        'content-length': String(f.content.length),
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        etag: `"${f.sha256}"`,
      })
      .end(f.content);
  }
}

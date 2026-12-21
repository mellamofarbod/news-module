import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PhotoReferences } from './photo-references';
import { ApiBody, ApiConsumes, ApiOkResponse, ApiProduces, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { DraftImages } from './draft-images';
import { Type } from 'class-transformer';
import { ValidateNested, ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { FeedFilters, ImageOptions, SourceKind, WritingMode } from '../../../../packages/shared/src';
import { NewsAI } from './ai';
import { Collection } from './collection';
import { Database, mode, reviewer } from './database';
import { NewsService, reportView } from './news.service';

const flags = ['unread', 'bookmarks', 'breaking'] as const;
const kinds = ['LOCAL', 'SOCIAL', 'INTERNATIONAL', 'DISCOVERY', 'WORLD', 'MANUAL'] as const;

class FeedQuery implements FeedFilters {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) source?: string;
  @ApiPropertyOptional({ enum: kinds }) @IsOptional() @IsIn(kinds) kind?: SourceKind;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) section?: string;
  @ApiPropertyOptional({ enum: flags }) @IsOptional() @IsIn(flags) flag?: FeedFilters['flag'];
  @ApiPropertyOptional({ enum: ['feed', 'discovery', 'world:US', 'world:GB', 'world:AE'] }) @IsOptional() @IsIn(['feed', 'discovery', 'world:US', 'world:GB', 'world:AE']) region?: string;
  @ApiPropertyOptional({ enum: ['fa', 'en'] }) @IsOptional() @IsIn(['fa', 'en']) language?: string;
  @ApiPropertyOptional({ enum: ['1', '6', '24', '168'] }) @IsOptional() @IsIn(['1', '6', '24', '168']) period?: FeedFilters['period'];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) group?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) cursor?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() until?: string;
}
class StateBody {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() read?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() bookmarked?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() breaking?: boolean;
}
class EnabledBody { @ApiProperty() @IsBoolean() enabled!: boolean; }
class PreferencesBody {
  @ApiPropertyOptional({ enum: ['medium', 'high'] }) @IsOptional() @IsIn(['medium', 'high']) imageQuality?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() autoReference?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() liveImageSearch?: boolean;
  @ApiPropertyOptional({ enum: ['flare', 'sunburst'] }) @IsOptional() @IsIn(['flare', 'sunburst']) imageModel?: string;
  @ApiPropertyOptional({ enum: ['photo', 'editorial', 'conceptual'] }) @IsOptional() @IsIn(['photo', 'editorial', 'conceptual']) imageStyle?: string;
  @ApiPropertyOptional({ enum: ['wide', 'square'] }) @IsOptional() @IsIn(['wide', 'square']) imageRatio?: string;
  @ApiPropertyOptional({ enum: ['comfortable', 'compact'] }) @IsOptional() @IsIn(['comfortable', 'compact']) density?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(300) @Max(520) feedWidth?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() navCollapsed?: boolean;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(60) @IsString({ each: true }) @MaxLength(60, { each: true }) keywords?: string[];
}
class TitleBody {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(500) title!: string;
}
class ManualBody extends TitleBody {
  @ApiProperty() @IsString() @MaxLength(2_000) url!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50_000) text?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) sourceId?: string;
}
class EventBody extends TitleBody {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) reportIds!: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) mergeIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() eventId?: string;
}
class GroupBody extends TitleBody {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) sourceIds!: string[];
}
class WatchBody extends GroupBody {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(200, { each: true }) terms!: string[];
}
class SavedBody extends TitleBody {
  @ApiProperty({ type: FeedQuery }) @IsObject() filters!: FeedFilters;
}
class IntelQuery {
  @ApiPropertyOptional({ enum: [1, 6, 24] }) @IsOptional() @Type(() => Number) @IsIn([1, 6, 24]) hours = 6;
}
class TrendsQuery {
  @ApiPropertyOptional({ enum: ['IR', 'US', 'GB', 'AE'] }) @IsOptional() @IsIn(['IR', 'US', 'GB', 'AE']) region = 'IR';
  @ApiPropertyOptional({ enum: ['true', 'false'] }) @IsOptional() @IsIn(['true', 'false']) iran = 'false';
}
const writingModes = ['standard', 'quick', 'detailed', 'attributed'] as const;
class ImageChoice implements ImageOptions {
  @ApiPropertyOptional({ enum: ['flare', 'sunburst'] }) @IsOptional() @IsIn(['flare', 'sunburst']) imageModel?: ImageOptions['imageModel'];
  @ApiPropertyOptional({ description: 'auto, none or a temporary reference ID' }) @IsOptional() @IsString() @MaxLength(64) referenceId?: string;
}
class Excerpt {
  @ApiProperty() @IsString() @MaxLength(160) id!: string;
  @ApiProperty() @IsString() @MaxLength(6000) text!: string;
}
class GenerateBody extends ImageChoice {
  @ApiPropertyOptional({ enum: writingModes }) @IsOptional() @IsIn(writingModes) writingMode?: WritingMode;
  @ApiPropertyOptional({ type: [Excerpt] }) @IsOptional() @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => Excerpt) excerpts?: Excerpt[];
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() generateImage?: boolean;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @IsString({ each: true }) sourceIds!: string[];
  @ApiProperty({ enum: ['neutral', 'formal', 'plain'] }) @IsIn(['neutral', 'formal', 'plain']) tone!: string;
  @ApiProperty({ enum: ['short', 'medium', 'long'] }) @IsIn(['short', 'medium', 'long']) length!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2_000) instructions?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() draftId?: string;
}
class ImageRequest extends ImageChoice {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) prompt?: string;
}
class ImageMetadata {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(64) revision!: string;
  @ApiProperty() @IsString() @MaxLength(500) caption!: string;
  @ApiProperty() @IsString() @MaxLength(500) alt!: string;
}
class ArchiveQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) cursor?: string;
}
class DraftBody {
  @ApiPropertyOptional({ enum: writingModes }) @IsOptional() @IsIn(writingModes) writingMode?: WritingMode;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) sourceIds?: string[];
  @ApiPropertyOptional({ type: ImageMetadata }) @IsOptional() @IsObject() @ValidateNested() @Type(() => ImageMetadata) image?: ImageMetadata;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(400) headline!: string;
  @ApiProperty() @IsString() @MaxLength(4_000) lead!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(50_000) body!: string;
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayMaxSize(12) @IsInt({ each: true }) citations!: number[];
}
const title = (value: string) => {
  const result = value.trim();
  if (!result) throw new BadRequestException('عنوان را وارد کنید');
  return result;
};

@ApiTags('News')
@Controller('news')
export class NewsController {
  constructor(
    private readonly news: NewsService, private readonly db: Database,
    private readonly collector: Collection, private readonly ai: NewsAI, private readonly images: DraftImages, private readonly photos: PhotoReferences,
  ) {}

  @Get('status') status() { return this.news.status(this.ai.configured); }
  @Post('refresh') refresh() { void this.collector.refresh(); return { running: this.collector.active }; }
  @Get('preferences') preferences() { return this.news.preferences(); }
  @Patch('preferences') updatePreferences(@Body() body: PreferencesBody) {
    const patch = Object.fromEntries(Object.entries(body).filter(([, value]) => value != null));
    if (body.keywords && !body.keywords.every(term => term.trim())) throw new BadRequestException('کلیدواژه نمی‌تواند خالی باشد');
    return this.news.updatePreferences(patch);
  }
  @Get('sources') sources() { return this.news.sources(); }
  @Patch('sources/:id') toggleSource(@Param('id') id: string, @Body() body: EnabledBody) { return this.news.toggleSource(id, body.enabled); }
  @Patch('endpoints/:id') toggleEndpoint(@Param('id') id: string, @Body() body: EnabledBody) { return this.news.toggleSource(id, body.enabled, true); }

  @Get('reports') feed(@Query() { cursor, until, ...filters }: FeedQuery) { return this.news.feed(filters, cursor, until); }
  @Get('selected') selected(@Query('ids') ids?: string) {
    return this.news.reports(typeof ids === 'string' ? ids.slice(0, 2100).split(',').filter(Boolean).slice(0, 12) : []);
  }
  @Post('reports') manual(@Body() body: ManualBody) { return this.news.manual({ ...body, title: title(body.title) }); }
  @Get('reports/:id') report(@Param('id') id: string) { return this.news.report(id); }
  @Patch('reports/:id') state(@Param('id') id: string, @Body() body: StateBody) { return this.news.state(id, body); }
  @Post('reports/:id/translate') translate(@Param('id') id: string) { return this.ai.translate(id); }

  @Get('events') events(@Query() query: FeedQuery) { return this.news.events(query); }
  @Get('events/:id/coverage') coverage(@Param('id') id: string, @Query() query: FeedQuery) { return this.news.event(id, query); }
  @Get('suggestions') suggestions(@Query('ids') ids: string) {
    return this.news.suggestions(typeof ids === 'string' ? ids.slice(0, 2100).split(',').filter(Boolean).slice(0, 12) : []);
  }
  @Get('events/:id') event(@Param('id') id: string) { return this.news.event(id); }
  @Post('events') correct(@Body() body: EventBody) { return this.news.correctEvent(title(body.title), body.reportIds, body.eventId, body.mergeIds); }
  @Get('intel') intel(@Query() query: IntelQuery) { return this.news.intel(query.hours); }
  @Get('trends') trends(@Query() query: TrendsQuery) { return this.news.trends(query.region, query.iran === 'true'); }

  @Get('watches') watches() { return this.db.watch.findMany({ where: { mode, userId: reviewer }, orderBy: { createdAt: 'desc' } }); }
  @Post('watches') watch(@Body() body: WatchBody) {
    const terms = [...new Set(body.terms.map(term => term.trim()).filter(Boolean))];
    if (!terms.length) throw new BadRequestException('دست‌کم یک کلیدواژه را وارد کنید');
    return this.db.watch.create({ data: { ...body, title: title(body.title), terms, mode, userId: reviewer } });
  }
  @Delete('watches/:id') async removeWatch(@Param('id') id: string) {
    await this.db.watch.deleteMany({ where: { id, mode, userId: reviewer } });
    return { id };
  }
  @Get('alerts') async alerts() {
    const rows = await this.db.alert.findMany({
      where: { watch: { mode, userId: reviewer } },
      include: { watch: true, report: { include: { source: true, states: { where: { userId: reviewer } } } } },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
    return rows.map(row => ({ id: row.id, watchTitle: row.watch.title, report: reportView(row.report), acknowledged: row.acknowledged, createdAt: row.createdAt }));
  }
  @Patch('alerts/:id') async acknowledge(@Param('id') id: string) {
    const result = await this.db.alert.updateMany({ where: { id, watch: { mode, userId: reviewer } }, data: { acknowledged: true } });
    if (!result.count) throw new NotFoundException('اعلان پیدا نشد');
    return { id };
  }

  @Get('saved-searches') saved() { return this.db.savedSearch.findMany({ where: { userId: reviewer }, orderBy: { title: 'asc' } }); }
  @Post('saved-searches') saveSearch(@Body() body: SavedBody) {
    const allowed = ['q', 'source', 'kind', 'section', 'flag', 'region', 'language', 'period', 'group'];
    const filters = Object.fromEntries(Object.entries(body.filters).filter(([key, value]) => allowed.includes(key) && typeof value === 'string' && value.length <= 200));
    return this.db.savedSearch.create({ data: { title: title(body.title), filters, userId: reviewer } });
  }
  @Delete('saved-searches/:id') async deleteSearch(@Param('id') id: string) {
    await this.db.savedSearch.deleteMany({ where: { id, userId: reviewer } });
    return { id };
  }

  @Get('groups') groups() { return this.db.sourceGroup.findMany({ where: { userId: reviewer }, orderBy: { title: 'asc' } }); }
  @Post('groups') group(@Body() body: GroupBody) {
    return this.db.sourceGroup.create({ data: { ...body, title: title(body.title), userId: reviewer } });
  }
  @Delete('groups/:id') async deleteGroup(@Param('id') id: string) {
    await this.db.sourceGroup.deleteMany({ where: { id, userId: reviewer } });
    return { id };
  }

  @Get('photo-references') references(@Query('ids') ids: string) {
    return this.photos.discover(typeof ids === 'string' ? ids.slice(0, 2100).split(',').filter(Boolean).slice(0, 12) : []);
  }
  @Post('photo-references') @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8_388_608, files: 1, fields: 0 } }))
  upload(@UploadedFile() file?: { buffer: Buffer }) { return this.photos.upload(file?.buffer); }

  @Get('archive') archive(@Query() query: ArchiveQuery) { return this.ai.archive(query.q, query.cursor); }
  @Post('drafts') createDraft(@Body() body: DraftBody) { return this.ai.save(undefined, body); }
  @Delete('drafts/:id') removeDraft(@Param('id') id: string) { return this.ai.remove(id); }
  @Get('drafts') drafts() { return this.ai.list(); }
  @Get('drafts/:id/image') draftImage(@Param('id') id: string) { return this.images.status(id); }
  @Post('drafts/:id/image') renderImage(@Param('id') id: string, @Body() body: ImageRequest) {
    return this.images.start(id, body.prompt, body);
  }
  @Delete('drafts/:id/image') removeImage(@Param('id') id: string) { return this.images.remove(id); }
  @Get('drafts/:id/image/:revision') @ApiProduces('image/png') @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  imageFile(@Param('id') id: string, @Param('revision') revision: string) { return this.images.file(id, revision); }
  @Get('drafts/:id') draft(@Param('id') id: string) { return this.ai.get(id); }
  @Post('drafts/generate') generate(@Body() body: GenerateBody) { return this.ai.generate(body); }
  @Patch('drafts/:id') saveDraft(@Param('id') id: string, @Body() body: DraftBody) { return this.ai.save(id, body); }
}

import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

/** Valida que un parámetro sea un ObjectId de Mongo (evita errores 500 por CastError). */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isValidObjectId(value))
      throw new BadRequestException(`"${value}" no es un id válido`);
    return value;
  }
}

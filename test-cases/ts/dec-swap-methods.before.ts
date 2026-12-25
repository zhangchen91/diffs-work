@Controller('users')
export class UsersController {
  @Get(':id')
  remove(@Param('id') id: string) {
    return this.users.remove(id);
  }

  @Delete(':id')
  findOne(@Param('id') id: string) {
    return this.users.findOne(id);
  }
}

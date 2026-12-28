export class UsersController {
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.users.remove(id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.users.findOne(id);
  }
}

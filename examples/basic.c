#include "bloodframe.h"
#include <assert.h>
int main(void) {
    int32_t v[] = {3, -1, 4};
    uint32_t k[] = {0, 0, 1}, ids[3];
    uint8_t valid[] = {1, 0, 1};
    int64_t out[8];
    assert(bf_select(v, 3, valid, 3, 0, 4, ids, 3) == 2);
    assert(bf_group(k, 3, v, 3, ids, 2, 2, out, 8) == 2);
    assert(out[1] == 3 && out[5] == 4);
    assert(bf_window(v, 3, valid, 3, 3, out, 6) == 3);
    assert(out[4] == 7 && out[5] == 2);
    int32_t picked[2];
    uint8_t flags[2];
    assert(bf_gather(v,3,valid,3,ids,2,picked,2,flags,2)==2);
    assert(picked[0]==3 && picked[1]==4 && flags[0] && flags[1]);
    assert(bf_profile(v,3,valid,3,out,5)==1 && out[1]==1 && out[3]==3);
    return 0;
}
